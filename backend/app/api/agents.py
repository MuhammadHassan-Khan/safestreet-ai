from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.constants import AGENT_DEFINITIONS
from app.database.session import get_db
from app.models.entities import AgentExecution, AgentLog, Notification, WorkflowRun
from app.schemas.schemas import AgentExecutionOut, AgentLogOut, AgentStatusOut

router = APIRouter(prefix="/api/agents", tags=["agents"])


@router.get("")
def list_agents(db: Session = Depends(get_db)):
    definitions = []
    pending_alerts = db.scalar(
        select(func.count(Notification.id)).where(Notification.kind == "public_alert", Notification.approval_state == "pending")
    ) or 0
    for agent_id, meta in AGENT_DEFINITIONS.items():
        latest = db.scalar(
            select(AgentExecution).where(AgentExecution.agent_id == agent_id).order_by(AgentExecution.started_at.desc())
        )
        total_runs = db.scalar(select(func.count(AgentExecution.id)).where(AgentExecution.agent_id == agent_id)) or 0
        failed_runs = db.scalar(
            select(func.count(AgentExecution.id)).where(AgentExecution.agent_id == agent_id, AgentExecution.status == "failed")
        ) or 0
        state = "idle"
        last_message = None
        if agent_id == "orchestrator":
            workflow = db.scalar(select(WorkflowRun).order_by(WorkflowRun.started_at.desc()))
            if workflow is not None:
                state = {"running": "running", "completed_with_errors": "failed", "failed": "failed"}.get(workflow.status, "completed")
                last_run = workflow.started_at
                last_incident_id = workflow.incident_id
                last_message = (workflow.summary or {}).get("agent_summaries", {}).get("orchestrator") or f"Workflow {workflow.status}"
                definitions.append(
                    AgentStatusOut(
                        id=agent_id,
                        name=meta["name"],
                        role=meta["role"],
                        tier=meta["tier"],
                        optional=meta["optional"],
                        state=state,
                        last_run_at=last_run,
                        last_incident_id=last_incident_id,
                        last_message=last_message,
                        total_runs=total_runs,
                        failed_runs=failed_runs,
                    )
                )
                continue
        elif latest is not None:
            state = {"running": "running", "failed": "failed", "completed": "completed", "skipped": "completed"}.get(latest.status, "idle")
            if agent_id == "notification" and latest.status == "completed" and pending_alerts > 0:
                state = "waiting_approval"
            last_message = (latest.result or {}).get("summary") or latest.error_summary
        definitions.append(
            AgentStatusOut(
                id=agent_id,
                name=meta["name"],
                role=meta["role"],
                tier=meta["tier"],
                optional=meta["optional"],
                state=state,
                last_run_at=latest.started_at if latest else None,
                last_incident_id=latest.incident_id if latest else None,
                last_message=last_message,
                total_runs=total_runs,
                failed_runs=failed_runs,
            )
        )
    return {
        "agents": definitions,
        "pending_approvals": pending_alerts,
        "activity_channels": {"agents": "/ws/agents", "incidents": "/ws/incidents"},
    }


@router.get("/activity", response_model=list[AgentLogOut])
def agent_activity(
    limit: int = Query(default=50, ge=1, le=200),
    incident_id: str | None = None,
    workflow_id: str | None = None,
    agent_id: str | None = None,
    event_type: str | None = None,
    db: Session = Depends(get_db),
):
    stmt = select(AgentLog)
    if incident_id:
        stmt = stmt.where(AgentLog.incident_id == incident_id)
    if workflow_id:
        stmt = stmt.where(AgentLog.workflow_id == workflow_id)
    if agent_id:
        stmt = stmt.where(AgentLog.agent_id == agent_id)
    if event_type:
        stmt = stmt.where(AgentLog.event_type == event_type)
    stmt = stmt.order_by(AgentLog.created_at.desc()).limit(limit)
    rows = list(db.scalars(stmt).all())
    return rows


@router.get("/executions", response_model=list[AgentExecutionOut])
def agent_executions(
    limit: int = Query(default=50, ge=1, le=200),
    incident_id: str | None = None,
    workflow_id: str | None = None,
    agent_id: str | None = None,
    db: Session = Depends(get_db),
):
    stmt = select(AgentExecution)
    if incident_id:
        stmt = stmt.where(AgentExecution.incident_id == incident_id)
    if workflow_id:
        stmt = stmt.where(AgentExecution.workflow_id == workflow_id)
    if agent_id:
        stmt = stmt.where(AgentExecution.agent_id == agent_id)
    stmt = stmt.order_by(AgentExecution.started_at.desc()).limit(limit)
    return list(db.scalars(stmt).all())


@router.get("/workflows")
def list_workflows(
    incident_id: str | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    stmt = select(WorkflowRun)
    if incident_id:
        stmt = stmt.where(WorkflowRun.incident_id == incident_id)
    stmt = stmt.order_by(WorkflowRun.started_at.desc()).limit(limit)
    workflows = list(db.scalars(stmt).all())
    return [
        {
            "id": w.id,
            "incident_id": w.incident_id,
            "correlation_id": w.correlation_id,
            "status": w.status,
            "started_at": w.started_at,
            "finished_at": w.finished_at,
            "summary": w.summary,
        }
        for w in workflows
    ]


@router.get("/workflows/{workflow_id}")
def get_workflow(workflow_id: str, db: Session = Depends(get_db)):
    workflow = db.get(WorkflowRun, workflow_id)
    if workflow is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow not found")
    executions = list(
        db.scalars(select(AgentExecution).where(AgentExecution.workflow_id == workflow_id).order_by(AgentExecution.started_at.asc())).all()
    )
    logs = list(
        db.scalars(select(AgentLog).where(AgentLog.workflow_id == workflow_id).order_by(AgentLog.created_at.asc())).all()
    )
    return {
        "id": workflow.id,
        "incident_id": workflow.incident_id,
        "correlation_id": workflow.correlation_id,
        "status": workflow.status,
        "started_at": workflow.started_at,
        "finished_at": workflow.finished_at,
        "summary": workflow.summary,
        "executions": [AgentExecutionOut.model_validate(e).model_dump(mode="json") for e in executions],
        "logs": [AgentLogOut.model_validate(l).model_dump(mode="json") for l in logs],
    }
