"""Master Orchestrator: plans, dispatches, aggregates and records the multi-agent workflow."""

from __future__ import annotations

import asyncio
import uuid
from typing import Any

from sqlalchemy import select

from app.agents import (
    classification,
    emergency,
    geospatial,
    image_analysis,
    notification,
    risk,
    safety,
    verification,
)
from app.agents.context import AgentContext
from app.agents.runner import execute_agent, record_skipped_agent
from app.core.constants import AGENT_DEFINITIONS, utcnow
from app.core.logging import get_logger
from app.database.session import SessionLocal
from app.models.entities import (
    Incident,
    IncidentLocation,
    RiskAssessment,
    VerificationRecord,
    WorkflowRun,
)
from app.schemas.schemas import AgentResult
from app.services.events import emit_agent_event, emit_incident_event

logger = get_logger(__name__)


def _d(result: AgentResult | None) -> dict[str, Any]:
    if result is None:
        return {}
    return result.model_dump(mode="json")


async def _node(agent_id: str, workflow_id: str, incident_id: str, func) -> AgentResult:
    """Run one agent node; never let an unexpected exception abort the whole workflow."""
    try:
        return await execute_agent(agent_id=agent_id, workflow_id=workflow_id, incident_id=incident_id, func=func)
    except Exception as exc:  # pragma: no cover - last-resort guard
        logger.exception("Agent node %s crashed outside runner", agent_id)
        return AgentResult(agent_id=agent_id, status="failed", summary=f"{agent_id} failed: {exc}", error=str(exc))


async def run_workflow(incident_id: str) -> dict[str, Any]:
    """Execute the full workflow for an incident. Returns a JSON-serializable summary."""
    workflow_id = str(uuid.uuid4())

    with SessionLocal() as db:
        incident = db.get(Incident, incident_id)
        if incident is None:
            raise ValueError(f"Incident {incident_id} not found")
        location = db.scalar(select(IncidentLocation).where(IncidentLocation.incident_id == incident_id))
        image = incident.images[0] if incident.images else None

        ctx = AgentContext(
            incident_id=incident.id,
            tracking_id=incident.tracking_id,
            category=incident.category,
            description=incident.description,
            latitude=location.latitude if location else 0.0,
            longitude=location.longitude if location else 0.0,
            area=(location.area if location else None) or (location.zone_name if location else None),
            created_at=incident.created_at,
            has_image=image is not None,
            image=({"mime_type": image.mime_type, "size_bytes": image.size_bytes, "original_name": image.original_name} if image else None),
        )

        db.add(
            WorkflowRun(
                id=workflow_id,
                incident_id=incident_id,
                correlation_id=workflow_id,
                status="running",
            )
        )
        db.commit()
        await emit_agent_event(
            db,
            "workflow.started",
            f"Workflow {workflow_id[:8]} started for incident {ctx.tracking_id}",
            workflow_id=workflow_id,
            incident_id=incident_id,
            agent_id="orchestrator",
            details={"agents_planned": list(AGENT_DEFINITIONS.keys()), "tracking_id": ctx.tracking_id},
        )

    prior: dict[str, dict[str, Any]] = {}

    # ---- Phase 1: independent checks run concurrently
    first_wave: list[Any] = [
        _node("classification", workflow_id, incident_id, lambda: classification.run(ctx)),
        _node("geospatial", workflow_id, incident_id, lambda: geospatial.run(ctx)),
    ]
    if ctx.has_image:
        first_wave.append(_node("image_analysis", workflow_id, incident_id, lambda: image_analysis.run(ctx)))
    else:
        first_wave.append(
            record_skipped_agent(
                agent_id="image_analysis", workflow_id=workflow_id, incident_id=incident_id, reason="No image attached to report"
            )
        )
    results = await asyncio.gather(*first_wave)
    for result in results:
        prior[result.agent_id] = _d(result)
    ctx.prior = prior

    # ---- Phase 2: verification from report + prior evidence
    v_res = await _node("verification", workflow_id, incident_id, lambda: verification.run(ctx))
    prior["verification"] = _d(v_res)
    ctx.prior = prior

    # ---- Phase 3: risk assessment
    r_res = await _node("risk_assessment", workflow_id, incident_id, lambda: risk.run(ctx))
    prior["risk_assessment"] = _d(r_res)
    ctx.prior = prior

    # ---- Phase 4: safety & compliance gate
    s_res = await _node("safety_compliance", workflow_id, incident_id, lambda: safety.run(ctx))
    prior["safety_compliance"] = _d(s_res)
    ctx.prior = prior

    risk_data = prior.get("risk_assessment", {}).get("data", {})
    safety_data = prior.get("safety_compliance", {}).get("data", {})
    risk_level = risk_data.get("level", "unknown")
    safety_decision = safety_data.get("decision", "human_review")
    high_risk = risk_level in ("high", "critical")

    # ---- Phase 5: emergency response draft (only when permitted)
    if high_risk and safety_decision != "blocked":
        e_res = await _node("emergency_response", workflow_id, incident_id, lambda: emergency.run(ctx))
    else:
        e_res = await record_skipped_agent(
            agent_id="emergency_response",
            workflow_id=workflow_id,
            incident_id=incident_id,
            reason=(
                "Safety gate blocked response drafting"
                if safety_decision == "blocked"
                else "Risk level below high; no public warning draft required"
            ),
        )
    prior["emergency_response"] = _d(e_res)
    ctx.prior = prior

    # ---- Phase 6: notification records (internal now, public alert draft only)
    if safety_decision != "blocked":
        n_res = await _node("notification", workflow_id, incident_id, lambda: notification.run(ctx))
    else:
        n_res = await record_skipped_agent(
            agent_id="notification", workflow_id=workflow_id, incident_id=incident_id, reason="Safety gate blocked notifications"
        )
    prior["notification"] = _d(n_res)
    ctx.prior = prior

    # ---- Persist domain records and advance the incident state
    v_data = prior.get("verification", {}).get("data", {})
    geo_data = prior.get("geospatial", {}).get("data", {})
    verification_status = v_data.get("status", "unverified") if v_res.status == "completed" else "unverified"
    next_status = "needs_info" if verification_status == "unverified" else "under_review"

    failed_agents = [r.agent_id for r in results + [v_res, r_res, s_res, e_res, n_res] if r.status == "failed"]

    with SessionLocal() as db:
        incident = db.get(Incident, incident_id)
        location = db.scalar(select(IncidentLocation).where(IncidentLocation.incident_id == incident_id))

        db.add(
            VerificationRecord(
                incident_id=incident_id,
                status=verification_status,
                rationale=v_data.get("rationale", "Verification unavailable."),
                actor="agent:verification",
            )
        )
        if risk_data:
            db.add(
                RiskAssessment(
                    incident_id=incident_id,
                    level=risk_data.get("level", "low"),
                    score=float(risk_data.get("score", 0)),
                    confidence=float(risk_data.get("confidence", 0)),
                    rationale=risk_data.get("rationale", []),
                    evidence={
                        "factors": risk_data.get("factors", {}),
                        "disclaimer": risk_data.get("disclaimer"),
                        "classification_agrees": prior.get("classification", {}).get("data", {}).get("category_agrees"),
                        "nearby_same_category": geo_data.get("nearby_same_category", 0),
                    },
                    rule_version=risk_data.get("rule_version", "rules-v1"),
                    next_action=risk_data.get("next_action", "Human review required"),
                )
            )
        if location is not None and geo_data.get("valid_coordinates"):
            public = geo_data.get("public_location", {})
            location.public_latitude = public.get("public_latitude", location.public_latitude)
            location.public_longitude = public.get("public_longitude", location.public_longitude)
            location.zone_name = geo_data.get("zone_name") or location.zone_name
            if geo_data.get("zone_id"):
                location.zone_id = geo_data["zone_id"]
            location.is_within_city = bool(geo_data.get("within_city", True))
            if not location.area and location.zone_name:
                location.area = location.zone_name

        status_changed = False
        if incident.status == "submitted":
            incident.status = next_status
            status_changed = True

        summary = {
            "workflow_id": workflow_id,
            "tracking_id": ctx.tracking_id,
            "risk_level": risk_level,
            "risk_score": risk_data.get("score"),
            "verification_status": verification_status,
            "safety_decision": safety_decision,
            "public_alert_draft_created": bool(prior.get("notification", {}).get("data", {}).get("public_draft_created")),
            "failed_agents": failed_agents,
            "agent_summaries": {k: v.get("summary") for k, v in prior.items()},
            "agent_statuses": {k: v.get("status") for k, v in prior.items()},
        }
        workflow = db.get(WorkflowRun, workflow_id)
        workflow.status = "completed" if not failed_agents else "completed_with_errors"
        workflow.finished_at = workflow.finished_at or utcnow()
        workflow.summary = summary
        db.commit()

        await emit_agent_event(
            db,
            "workflow.completed",
            f"Workflow finished for {ctx.tracking_id}: risk {risk_level}, safety {safety_decision}",
            workflow_id=workflow_id,
            incident_id=incident_id,
            agent_id="orchestrator",
            details={"summary": summary, "status": workflow.status},
        )

    await emit_incident_event(
        "incident.status_changed" if status_changed else "incident.workflow_completed",
        f"Incident {ctx.tracking_id} is now {next_status}",
        incident_id=incident_id,
        workflow_id=workflow_id,
        details={
            "tracking_id": ctx.tracking_id,
            "status": next_status,
            "risk_level": risk_level,
            "verification_status": verification_status,
            "public_alert_draft_created": summary["public_alert_draft_created"],
        },
    )
    if summary["public_alert_draft_created"]:
        await emit_incident_event(
            "notification.draft_created",
            f"Public alert draft created for {ctx.tracking_id}; awaiting human approval",
            incident_id=incident_id,
            workflow_id=workflow_id,
            details={"requires_approval": True, "tracking_id": ctx.tracking_id},
        )

    return summary
