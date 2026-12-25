from __future__ import annotations

import math
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import ValidationError
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.agents.orchestrator import run_workflow
from app.api.deps import client_key, get_current_user, get_current_user_optional, is_staff, require_roles
from app.core.config import get_settings
from app.core.constants import AGENT_DEFINITIONS, STATUS_TRANSITIONS, STATUSES
from app.database.session import get_db
from app.models.entities import (
    AgentExecution,
    AgentLog,
    AuditLog,
    Incident,
    IncidentImage,
    IncidentLocation,
    User,
    WorkflowRun,
)
from app.schemas.schemas import AssignRequest, IncidentCreate, IncidentStatusUpdate, VerifyRequest
from app.services.audit import record_audit
from app.services.events import emit_incident_event
from app.services.geo import coarsen_point
from app.services.rate_limit import check_rate_limit
from app.services.serializers import (
    incident_public_detail,
    incident_public_summary,
    incident_staff_detail,
    incident_staff_summary,
)
from app.services.storage import StorageError, resolve_stored_path, save_image, validate_image

router = APIRouter(prefix="/api/incidents", tags=["incidents"])

_EAGER = (
    selectinload(Incident.location),
    selectinload(Incident.images),
    selectinload(Incident.verifications),
    selectinload(Incident.risk_assessments),
)


def _load(db: Session, incident_id: str) -> Incident | None:
    stmt = select(Incident).where(or_(Incident.id == incident_id, Incident.tracking_id == incident_id)).options(*_EAGER)
    return db.scalar(stmt)


def _tracking_id() -> str:
    year = datetime.now(timezone.utc).year
    return f"KHI-{year}-{uuid.uuid4().hex[:6].upper()}"


def _get_or_404(db: Session, incident_id: str) -> Incident:
    incident = _load(db, incident_id)
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")
    return incident


@router.post("", status_code=status.HTTP_201_CREATED)
async def submit_incident(
    request: Request,
    category: str = Form(...),
    description: str = Form(...),
    latitude: float = Form(...),
    longitude: float = Form(...),
    area: str | None = Form(default=None),
    reporter_contact: str | None = Form(default=None),
    image: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
    user: User | None = Depends(get_current_user_optional),
):
    settings = get_settings()
    allowed, retry_after = check_rate_limit(f"incident-submit:{client_key(request, user)}", settings.rate_limit_per_minute, 60)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many report submissions. Please wait and try again.",
            headers={"Retry-After": str(retry_after)},
        )

    try:
        payload = IncidentCreate(
            category=(category or "").strip(),
            description=description or "",
            latitude=latitude,
            longitude=longitude,
            area=(area or "").strip() or None,
            reporter_contact=(reporter_contact or "").strip() or None,
        )
    except ValidationError as exc:
        detail = [
            {"loc": list(err.get("loc", [])), "msg": err.get("msg", "Invalid value"), "type": err.get("type", "value_error")}
            for err in exc.errors()
        ]
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=detail) from exc

    image_bytes: bytes | None = None
    image_mime: str | None = None
    if image is not None:
        image_bytes = await image.read()
        if image_bytes:
            try:
                image_mime, _ext = validate_image(image_bytes, image.content_type)
            except StorageError as exc:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        else:
            image_bytes = None

    now = datetime.now(timezone.utc)
    incident = Incident(
        tracking_id=_tracking_id(),
        category=payload.category,
        description=payload.description,
        status="submitted",
        source="citizen",
        is_synthetic=False,
        reporter_id=user.id if user else None,
        reporter_contact=payload.reporter_contact,
    )
    db.add(incident)
    db.flush()
    public_lat, public_lng = coarsen_point(payload.latitude, payload.longitude, payload.category)
    db.add(
        IncidentLocation(
            incident_id=incident.id,
            latitude=payload.latitude,
            longitude=payload.longitude,
            public_latitude=public_lat,
            public_longitude=public_lng,
            area=payload.area,
        )
    )
    if image_bytes is not None:
        try:
            stored = save_image(image_bytes, image_mime, original_name=getattr(image, "filename", None))
        except StorageError as exc:
            db.rollback()
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        db.add(
            IncidentImage(
                incident_id=incident.id,
                storage_key=stored.storage_key,
                original_name=getattr(image, "filename", None),
                mime_type=stored.mime_type,
                size_bytes=stored.size_bytes,
            )
        )
    record_audit(
        db,
        actor_id=user.id if user else None,
        actor_name=user.email if user else "anonymous",
        action="incident.created",
        target_type="incident",
        target_id=incident.id,
        details={"tracking_id": incident.tracking_id, "category": incident.category, "has_image": image_bytes is not None},
    )
    db.commit()
    incident_id = incident.id
    tracking_id = incident.tracking_id

    await emit_incident_event(
        "incident.created",
        f"New incident {tracking_id} submitted",
        incident_id=incident_id,
        details={"tracking_id": tracking_id, "category": payload.category, "status": "submitted"},
    )

    # Run the real multi-agent workflow before returning (structured results are persisted).
    await run_workflow(incident_id)

    db.expire_all()
    incident = _get_or_404(db, incident_id)
    return incident_staff_detail(db, incident)


@router.get("")
def list_incidents(
    status_filter: str | None = Query(default=None, alias="status"),
    category: str | None = None,
    risk_level: str | None = None,
    source: str | None = None,
    synthetic: bool | None = None,
    search: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User | None = Depends(get_current_user_optional),
):
    stmt = select(Incident).options(*_EAGER)
    if status_filter:
        stmt = stmt.where(Incident.status == status_filter)
    if category:
        stmt = stmt.where(Incident.category == category)
    if source:
        stmt = stmt.where(Incident.source == source)
    if synthetic is not None:
        stmt = stmt.where(Incident.is_synthetic.is_(synthetic))
    if search:
        like = f"%{search.strip()}%"
        stmt = stmt.where(or_(Incident.description.ilike(like), Incident.tracking_id.ilike(like), Incident.category.ilike(like)))
    stmt = stmt.order_by(Incident.created_at.desc())
    rows = list(db.scalars(stmt).unique().all())

    if risk_level:
        from app.services.serializers import latest_risk

        rows = [r for r in rows if (latest_risk(r).level if latest_risk(r) else None) == risk_level]

    total = len(rows)
    start = (page - 1) * page_size
    page_rows = rows[start : start + page_size]
    staff = is_staff(user)
    items = [incident_staff_summary(r) if staff else incident_public_summary(r) for r in page_rows]
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": max(1, math.ceil(total / page_size)),
    }


@router.get("/{incident_id}")
def get_incident(
    incident_id: str,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_current_user_optional),
):
    incident = _get_or_404(db, incident_id)
    workflow = db.scalar(select(WorkflowRun).where(WorkflowRun.incident_id == incident.id).order_by(WorkflowRun.started_at.desc()))
    if is_staff(user):
        return incident_staff_detail(db, incident)
    return incident_public_detail(incident, workflow.id if workflow else None)


@router.patch("/{incident_id}/status")
async def update_status(
    incident_id: str,
    payload: IncidentStatusUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("reviewer", "admin")),
):
    incident = _get_or_404(db, incident_id)
    current = incident.status
    target = payload.status
    if target == current:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Incident is already '{current}'")
    if target not in STATUS_TRANSITIONS.get(current, set()):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Invalid transition from '{current}' to '{target}'",
        )
    if target == "rejected" and (not payload.reason or len(payload.reason.strip()) < 3):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A rejection reason is required")
    incident.status = target
    incident.updated_at = datetime.now(timezone.utc)
    if target in ("resolved", "closed"):
        incident.closed_at = datetime.now(timezone.utc)
    if target == "under_review":
        incident.closed_at = None
    record_audit(
        db,
        actor_id=user.id,
        actor_name=user.email,
        action="incident.status_changed",
        target_type="incident",
        target_id=incident.id,
        reason=payload.reason,
        details={"from": current, "to": target, "tracking_id": incident.tracking_id},
    )
    db.commit()
    await emit_incident_event(
        "incident.status_changed",
        f"Incident {incident.tracking_id} changed from {current} to {target}",
        incident_id=incident.id,
        details={"from": current, "to": target, "tracking_id": incident.tracking_id},
    )
    db.expire_all()
    return incident_staff_detail(db, _get_or_404(db, incident_id))


@router.post("/{incident_id}/verify")
async def verify_incident(
    incident_id: str,
    payload: VerifyRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("reviewer", "admin")),
):
    from app.models.entities import VerificationRecord

    incident = _get_or_404(db, incident_id)
    record = VerificationRecord(incident_id=incident.id, status=payload.status, rationale=payload.rationale.strip(), actor=f"user:{user.email}")
    db.add(record)
    record_audit(
        db,
        actor_id=user.id,
        actor_name=user.email,
        action="incident.verified",
        target_type="incident",
        target_id=incident.id,
        reason=payload.rationale.strip(),
        details={"verification_status": payload.status},
    )
    db.commit()
    await emit_incident_event(
        "incident.verified",
        f"Incident {incident.tracking_id} verification set to {payload.status}",
        incident_id=incident.id,
        details={"verification_status": payload.status, "tracking_id": incident.tracking_id},
    )
    db.expire_all()
    return incident_staff_detail(db, _get_or_404(db, incident_id))


@router.post("/{incident_id}/assign")
async def assign_incident(
    incident_id: str,
    payload: AssignRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("reviewer", "admin")),
):
    incident = _get_or_404(db, incident_id)
    assignee = db.get(User, payload.assignee_id)
    if assignee is None or assignee.role.name not in ("reviewer", "admin"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Assignee must be an active reviewer or administrator")
    previous = incident.assigned_to
    incident.assigned_to = assignee.id
    incident.updated_at = datetime.now(timezone.utc)
    record_audit(
        db,
        actor_id=user.id,
        actor_name=user.email,
        action="incident.assigned",
        target_type="incident",
        target_id=incident.id,
        details={"assignee_id": assignee.id, "assignee_email": assignee.email, "previous": previous},
    )
    db.commit()
    await emit_incident_event(
        "incident.assigned",
        f"Incident {incident.tracking_id} assigned to {assignee.name}",
        incident_id=incident.id,
        details={"assignee_id": assignee.id, "tracking_id": incident.tracking_id},
    )
    db.expire_all()
    return incident_staff_detail(db, _get_or_404(db, incident_id))


@router.get("/{incident_id}/image")
def get_incident_image(
    incident_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Evidence images require authentication; storage keys are never exposed in public payloads."""
    incident = _get_or_404(db, incident_id)
    if not incident.images:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No image attached to this incident")
    image = incident.images[0]
    try:
        path = resolve_stored_path(image.storage_key)
    except (FileNotFoundError, StorageError):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image file is missing")
    return FileResponse(path, media_type=image.mime_type, filename=image.original_name or "evidence")


@router.get("/{incident_id}/history")
def get_incident_history(
    incident_id: str,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_current_user_optional),
):
    """Timeline of status changes, verification decisions and agent outcomes (no private data)."""
    incident = _get_or_404(db, incident_id)
    events: list[dict] = []

    def add(ts, kind, title, description):
        if ts is None:
            return
        events.append({"timestamp": ts, "kind": kind, "title": title, "description": description})

    add(incident.created_at, "created", "Report submitted", f"Tracking ID {incident.tracking_id} created in category '{incident.category}'.")
    for v in incident.verifications:
        add(v.created_at, "verification", f"Verification: {v.status.replace('_', ' ')}", v.rationale)
    audit_rows = db.scalars(
        select(AuditLog).where(AuditLog.target_type == "incident", AuditLog.target_id == incident.id).order_by(AuditLog.created_at.asc())
    ).all()
    for a in audit_rows:
        if a.action == "incident.created":
            continue
        label = a.action.replace("incident.", "").replace("_", " ").title()
        detail = a.reason or ""
        if a.details.get("from") and a.details.get("to"):
            detail = f"{a.details['from']} → {a.details['to']}" + (f" — {a.reason}" if a.reason else "")
        add(a.created_at, a.action, label, detail)
    workflows = db.scalars(select(WorkflowRun).where(WorkflowRun.incident_id == incident.id)).all()
    for w in workflows:
        for ex in db.scalars(select(AgentExecution).where(AgentExecution.workflow_id == w.id).order_by(AgentExecution.started_at.asc())).all():
            summary = (ex.result or {}).get("summary") or ex.error_summary or ex.status
            add(ex.started_at, "agent", f"{ex.agent_name} — {ex.status.replace('_', ' ')}", summary)
    events.sort(key=lambda e: e["timestamp"])
    return {"incident_id": incident.id, "tracking_id": incident.tracking_id, "events": events}
