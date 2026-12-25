from __future__ import annotations

from datetime import datetime, timezone

from app.agents.context import AgentContext, TransientAgentError
from app.core.constants import CATEGORIES
from app.database.session import SessionLocal
from app.models.entities import Notification
from app.schemas.schemas import AgentResult


def _load_incident(db, incident_id: str):
    from app.models.entities import Incident

    return db.get(Incident, incident_id)


async def run(ctx: AgentContext) -> AgentResult:
    """Creates internal in-app notifications immediately and public-alert drafts that stay
    approval-gated. Nothing is ever delivered to external channels by this agent."""
    safety = (ctx.prior.get("safety_compliance") or {}).get("data", {})
    emergency = (ctx.prior.get("emergency_response") or {}).get("data", {})
    risk = (ctx.prior.get("risk_assessment") or {}).get("data", {})
    label = CATEGORIES.get(ctx.category, {}).get("label", ctx.category)

    if not safety.get("permitted_actions") or "prepare_internal_notification" not in safety.get("permitted_actions", []):
        return AgentResult(
            agent_id="notification",
            status="completed",
            summary="No notifications prepared: safety gates blocked internal notification for this report.",
            data={"notifications": [], "created_count": 0, "public_draft_created": False},
            confidence=0.9,
        )

    created: list[dict] = []
    try:
        with SessionLocal() as db:
            internal = Notification(
                incident_id=ctx.incident_id,
                recipient_role="admin",
                channel="in_app",
                kind="internal",
                title=f"New {label} report {ctx.tracking_id} awaiting review",
                message=(
                    f"Risk: {risk.get('level', 'unknown')}. "
                    f"Verification: {(ctx.prior.get('verification') or {}).get('data', {}).get('status', 'unknown')}. "
                    f"Safety gate: {safety.get('decision', 'unknown')}. Open the admin queue to review."
                ),
                approval_state="not_required",
                delivery_state="delivered",
                delivered_at=datetime.now(timezone.utc),
                created_by="agent:notification",
                details={"incident_id": ctx.incident_id, "tracking_id": ctx.tracking_id, "risk_level": risk.get("level")},
            )
            db.add(internal)
            created.append({"kind": "internal", "title": internal.title, "approval_state": "not_required"})

            draft = emergency.get("draft_alert")
            if draft:
                alert = Notification(
                    incident_id=ctx.incident_id,
                    recipient_role="public",
                    channel="in_app",
                    kind="public_alert",
                    title=draft["title"],
                    message=draft["message"],
                    approval_state="pending",
                    delivery_state="not_sent",
                    created_by="agent:notification",
                    details={
                        "incident_id": ctx.incident_id,
                        "tracking_id": ctx.tracking_id,
                        "urdu_summary": draft.get("urdu_summary"),
                        "location_hint": draft.get("location_hint"),
                        "level": draft.get("level"),
                        "disclaimer": emergency.get("disclaimer"),
                    },
                )
                db.add(alert)
                created.append({"kind": "public_alert", "title": alert.title, "approval_state": "pending"})
            db.commit()
            for item in created:
                row = db.query(Notification).filter_by(incident_id=ctx.incident_id, kind=item["kind"]).order_by(Notification.created_at.desc()).first()
                item["id"] = row.id if row else None
    except Exception as exc:
        raise TransientAgentError(f"Failed to persist notifications: {exc}") from exc

    public_draft = any(item["kind"] == "public_alert" for item in created)
    summary = f"Created {len(created)} notification record(s): 1 internal in-app notification"
    summary += " and 1 public alert draft awaiting human approval." if public_draft else "."
    return AgentResult(
        agent_id="notification",
        status="completed",
        summary=summary,
        data={"notifications": created, "created_count": len(created), "public_draft_created": public_draft},
        confidence=0.9,
    )
