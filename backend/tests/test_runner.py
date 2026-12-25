"""Orchestrator & agent runtime tests: retries, timeouts, validation, persistence, concurrency."""

from __future__ import annotations

import asyncio

import pytest
from sqlalchemy import select

from app.agents import orchestrator
from app.agents.context import AgentValidationError, TransientAgentError
from app.agents.runner import execute_agent, record_skipped_agent
from app.database.session import SessionLocal
from app.models.entities import AgentExecution, AgentLog, Incident, Notification, WorkflowRun
from app.schemas.schemas import AgentResult


def _ok(agent_id="classification", **kwargs):
    async def _func():
        return AgentResult(agent_id=agent_id, status="completed", summary="done", data={"k": "v"}, confidence=0.8)

    return _func


def _logs(workflow_id, event_type=None):
    with SessionLocal() as db:
        stmt = select(AgentLog).where(AgentLog.workflow_id == workflow_id)
        if event_type:
            stmt = stmt.where(AgentLog.event_type == event_type)
        return list(db.scalars(stmt.order_by(AgentLog.created_at.asc())).all())


def _execution(workflow_id, agent_id):
    with SessionLocal() as db:
        return db.scalar(
            select(AgentExecution)
            .where(AgentExecution.workflow_id == workflow_id, AgentExecution.agent_id == agent_id)
            .order_by(AgentExecution.started_at.desc())
        )


async def test_execute_agent_persists_completed_result_with_events(client, submit_incident):
    body = submit_incident().json()
    wf, inc = body["workflow_id"], body["id"]
    result = await execute_agent(agent_id="classification", workflow_id=wf, incident_id=inc, func=_ok())
    assert result.status == "completed"
    execution = _execution(wf, "classification")
    # the last classification execution for this workflow is the one we just ran
    assert execution.status == "completed"
    assert execution.result["summary"] == "done"
    assert execution.attempt == 1
    events = [l.event_type for l in _logs(wf) if l.execution_id == execution.id]
    assert "agent.started" in events and "agent.completed" in events


async def test_transient_error_is_retried_then_succeeds(client, submit_incident):
    body = submit_incident().json()
    wf, inc = body["workflow_id"], body["id"]
    calls = {"n": 0}

    async def flaky():
        calls["n"] += 1
        if calls["n"] < 3:
            raise TransientAgentError(f"provider unavailable (attempt {calls['n']})")
        return AgentResult(agent_id="risk_assessment", status="completed", summary="recovered", data={}, confidence=0.7)

    result = await execute_agent(agent_id="risk_assessment", workflow_id=wf, incident_id=inc, func=flaky, retries=2)
    assert result.status == "completed"
    assert calls["n"] == 3
    execution = _execution(wf, "risk_assessment")
    assert execution.attempt == 3
    retries = [l for l in _logs(wf, "agent.retrying") if l.execution_id == execution.id]
    assert len(retries) == 2


async def test_retries_exhausted_returns_failed_result(client, submit_incident):
    body = submit_incident().json()
    wf, inc = body["workflow_id"], body["id"]
    calls = {"n": 0}

    async def always_fail():
        calls["n"] += 1
        raise TransientAgentError("provider still down")

    result = await execute_agent(
        agent_id="geospatial", workflow_id=wf, incident_id=inc, func=always_fail, retries=1
    )
    assert result.status == "failed"
    assert "provider still down" in (result.error or "")
    assert calls["n"] == 2
    execution = _execution(wf, "geospatial")
    assert execution.status == "failed"
    assert execution.error_summary
    failed_logs = [l for l in _logs(wf, "agent.failed") if l.execution_id == execution.id]
    assert failed_logs


async def test_validation_failure_not_retried_mismatched_id(client, submit_incident):
    body = submit_incident().json()
    wf, inc = body["workflow_id"], body["id"]
    calls = {"n": 0}

    async def wrong_id():
        calls["n"] += 1
        return AgentResult(agent_id="risk_assessment", status="completed", summary="wrong agent", data={})

    result = await execute_agent(agent_id="classification", workflow_id=wf, incident_id=inc, func=wrong_id, retries=3)
    assert result.status == "failed"
    assert calls["n"] == 1
    execution = _execution(wf, "classification")
    assert execution.attempt == 1
    retries = [l for l in _logs(wf, "agent.retrying") if l.execution_id == execution.id]
    assert retries == []


async def test_validation_failure_non_result_payload_not_retried(client, submit_incident):
    body = submit_incident().json()
    wf, inc = body["workflow_id"], body["id"]
    calls = {"n": 0}

    async def bad_payload():
        calls["n"] += 1
        return {"not": "an agent result"}  # type: ignore[return-value]

    result = await execute_agent(agent_id="verification", workflow_id=wf, incident_id=inc, func=bad_payload, retries=2)
    assert result.status == "failed"
    assert calls["n"] == 1


async def test_validation_error_raised_is_not_retried(client, submit_incident):
    body = submit_incident().json()
    wf, inc = body["workflow_id"], body["id"]
    calls = {"n": 0}

    async def invalid_output():
        calls["n"] += 1
        raise AgentValidationError("model schema mismatch")

    result = await execute_agent(agent_id="safety_compliance", workflow_id=wf, incident_id=inc, func=invalid_output, retries=3)
    assert result.status == "failed"
    assert calls["n"] == 1
    assert "Invalid agent output" in (result.error or "")


async def test_pydantic_invalid_result_not_retried(client, submit_incident):
    body = submit_incident().json()
    wf, inc = body["workflow_id"], body["id"]
    calls = {"n": 0}

    async def out_of_range():
        calls["n"] += 1
        return AgentResult.model_construct(agent_id="classification", status="completed", summary="x", data={}, confidence=9.0, error=None)

    result = await execute_agent(agent_id="classification", workflow_id=wf, incident_id=inc, func=out_of_range, retries=2)
    assert result.status == "failed"
    assert calls["n"] == 1


async def test_agent_timeout_fails_cleanly(client, submit_incident):
    body = submit_incident().json()
    wf, inc = body["workflow_id"], body["id"]

    async def slow():
        await asyncio.sleep(0.5)
        return AgentResult(agent_id="classification", status="completed", summary="too late")

    result = await execute_agent(agent_id="classification", workflow_id=wf, incident_id=inc, func=slow, retries=0, timeout=0.05)
    assert result.status == "failed"
    assert "Timed out" in (result.error or "")


async def test_skipped_agent_persisted_with_skipped_event(client, submit_incident):
    body = submit_incident().json()
    wf, inc = body["workflow_id"], body["id"]
    result = await record_skipped_agent(agent_id="emergency_response", workflow_id=wf, incident_id=inc, reason="No escalation needed")
    assert result.status == "skipped"
    execution = _execution(wf, "emergency_response")
    assert execution.status == "skipped"
    assert execution.result["data"]["skipped_reason"] == "No escalation needed"
    assert [l for l in _logs(wf, "agent.skipped") if l.execution_id == execution.id]


# ----------------------------------------------------------------- end-to-end workflow


def test_workflow_persists_correlation_id_and_all_agent_events(client, submit_incident):
    body = submit_incident().json()
    wf, inc = body["workflow_id"], body["id"]
    with SessionLocal() as db:
        workflow = db.get(WorkflowRun, wf)
        assert workflow is not None
        assert workflow.correlation_id == workflow.id
        executions = list(db.scalars(select(AgentExecution).where(AgentExecution.workflow_id == wf)).all())
        logs = list(db.scalars(select(AgentLog).where(AgentLog.workflow_id == wf)).all())
    assert {e.agent_id for e in executions} == {
        "classification", "geospatial", "image_analysis", "verification", "risk_assessment",
        "safety_compliance", "emergency_response", "notification",
    }
    assert all(l.workflow_id == wf for l in logs)
    event_types = {l.event_type for l in logs}
    assert {"workflow.started", "workflow.completed", "agent.started", "agent.completed"} <= event_types
    assert workflow.status == "completed"


def test_low_risk_no_image_incident_skips_optional_agents(client, submit_incident):
    body = submit_incident(category="street_lighting", description="The street light near my house is not working since yesterday evening and the road is dark.").json()
    wf = body["workflow_id"]
    image = _execution(wf, "image_analysis")
    emergency = _execution(wf, "emergency_response")
    assert image.status == "skipped"
    assert emergency.status == "skipped"
    assert body["risk_assessment"]["level"] == "low"
    with SessionLocal() as db:
        notifications = list(db.scalars(select(Notification).where(Notification.incident_id == body["id"])).all())
    assert [n.kind for n in notifications] == ["internal"]
    assert notifications[0].approval_state == "not_required"


def test_high_risk_incident_prepares_pending_public_alert_draft(client, submit_incident, admin_headers):
    body = submit_incident(
        category="fire_smoke",
        description="Urgent! Thick smoke and flames are coming from a shop near the main market and people are trapped inside, please send help immediately.",
    ).json()
    wf = body["workflow_id"]
    assert body["risk_assessment"]["level"] in ("high", "critical")
    assert _execution(wf, "emergency_response").status == "completed"
    assert _execution(wf, "notification").status == "completed"
    alerts = client.get(
        "/api/notifications", params={"kind": "public_alert", "incident_id": body["id"]}, headers=admin_headers
    ).json()
    assert len(alerts) == 1
    assert alerts[0]["approval_state"] == "pending"
    assert alerts[0]["delivery_state"] == "not_sent"
    assert "DRAFT" in alerts[0]["message"]
    # Nothing is externally delivered before approval
    assert alerts[0]["delivered_at"] is None


def test_duplicate_report_end_to_end_routes_to_human_review(client, submit_incident, admin_headers):
    description = "An open manhole without any cover is lying in the middle of the road near the market and children could fall inside after dark."
    first = submit_incident(category="road_hazard", description=description, latitude="24.9001", longitude="67.0501").json()
    second = submit_incident(category="road_hazard", description=description, latitude="24.9002", longitude="67.0502").json()
    assert second["verifications"][-1]["status"] == "needs_human_review"
    assert first["id"] != second["id"]
    wf = second["workflow_id"]
    with SessionLocal() as db:
        workflow = db.get(WorkflowRun, wf)
        assert "duplicate" in workflow.summary["agent_summaries"]["verification"].lower()
        assert workflow.summary["safety_decision"] == "human_review"
        assert workflow.summary["public_alert_draft_created"] is False
    alerts = client.get("/api/notifications", params={"kind": "public_alert", "incident_id": second["id"]}, headers=admin_headers).json()
    assert alerts == []


def test_core_agent_failure_does_not_crash_workflow(client, submit_incident, monkeypatch):
    async def boom(_ctx):
        raise AgentValidationError("simulated agent crash")

    monkeypatch.setattr(orchestrator.classification, "run", boom)
    response = submit_incident()
    assert response.status_code == 201, response.text
    body = response.json()
    wf = body["workflow_id"]
    with SessionLocal() as db:
        workflow = db.get(WorkflowRun, wf)
        assert workflow.status == "completed_with_errors"
        assert workflow.summary["failed_agents"] == ["classification"]
        classification_exec = db.scalar(
            select(AgentExecution).where(AgentExecution.workflow_id == wf, AgentExecution.agent_id == "classification")
        )
        assert classification_exec.status == "failed"
        assert "simulated agent crash" in (classification_exec.error_summary or "")
    # Other agents still ran and the incident was routed for review
    assert body["risk_assessment"] is not None
    assert body["status"] in ("under_review", "needs_info")


async def test_first_wave_agents_run_concurrently(client, submit_incident, monkeypatch):
    body = submit_incident().json()
    # Prepare a fresh incident without workflow? Reuse submit: workflow already ran. Instead run only the concurrency probe
    # by calling orchestrator's runner directly with two interactive agents on a fresh incident created via the API.
    geo_started = asyncio.Event()

    async def class_probe(_ctx):
        # Would time out if agents ran sequentially (geospatial never starts while classification blocks).
        await asyncio.wait_for(geo_started.wait(), 2.0)
        return AgentResult(agent_id="classification", status="completed", summary="probe", data={}, confidence=0.8)

    async def geo_probe(_ctx):
        geo_started.set()
        return AgentResult(agent_id="geospatial", status="completed", summary="probe", data={}, confidence=0.8)

    monkeypatch.setattr(orchestrator.classification, "run", class_probe)
    monkeypatch.setattr(orchestrator.geospatial, "run", geo_probe)
    fresh = submit_incident().json()
    with SessionLocal() as db:
        executions = list(db.scalars(select(AgentExecution).where(AgentExecution.workflow_id == fresh["workflow_id"])).all())
    statuses = {e.agent_id: e.status for e in executions}
    assert statuses["classification"] == "completed"
    assert statuses["geospatial"] == "completed"
    assert fresh["workflow_id"] != body["workflow_id"]
