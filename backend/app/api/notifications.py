from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.database.session import get_db
from app.models.entities import Incident, Notification, User
from app.schemas.schemas import NotificationCreate, NotificationDecision, NotificationOut
from app.services.audit import record_audit
from app.services.events import emit_incident_event

router = APIRouter(prefix="/api/notifications", tags=["notifications"])

_STAFF = ("reviewer", "admin")


def _out(n: Notification) -> dict:
    return NotificationOut.model_validate(n).model_dump(mode="json")


@router.get("", response_model=list[NotificationOut])
def list_notifications(
    kind: str | None = None,
    approval_state: str | None = None,
    incident_id: str | None = None,
    limit: int = Query(default=100, ge=1, le=200),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    stmt = select(Notification).order_by(Notification.created_at.desc()).limit(limit)
    if user.role.name not in _STAFF:
        # Citizens only ever see notifications explicitly addressed to them.
        stmt = stmt.where(Notification.recipient_id == user.id)
    if kind:
        stmt = stmt.where(Notification.kind == kind)
    if approval_state:
        stmt = stmt.where(Notification.approval_state == approval_state)
    if incident_id:
        stmt = stmt.where(Notification.incident_id == incident_id)
    return list(db.scalars(stmt).all())


@router.post("", response_model=NotificationOut, status_code=status.HTTP_201_CREATED)
async def create_notification(
    payload: NotificationCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin")),
):
    if payload.incident_id and db.get(Incident, payload.incident_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")
    now = datetime.now(timezone.utc)
    if payload.kind == "public_alert":
        approval_state, delivery_state, delivered_at = "pending", "not_sent", None
    else:
        approval_state, delivery_state, delivered_at = "not_required", "delivered", now
    notification = Notification(
        incident_id=payload.incident_id,
        recipient_role=payload.recipient_role,
        channel=payload.channel,
        kind=payload.kind,
        title=payload.title.strip(),
        message=payload.message.strip(),
        approval_state=approval_state,
        delivery_state=delivery_state,
        delivered_at=delivered_at,
        created_by=f"user:{user.email}",
        details={"created_via": "api"},
    )
    db.add(notification)
    record_audit(
        db,
        actor_id=user.id,
        actor_name=user.email,
        action="notification.created",
        target_type="notification",
        target_id=notification.id,
        details={"kind": payload.kind, "incident_id": payload.incident_id, "approval_state": approval_state},
    )
    db.commit()
    db.refresh(notification)
    return notification


@router.post("/{notification_id}/approve", response_model=NotificationOut)
async def approve_notification(
    notification_id: str,
    payload: NotificationDecision | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("reviewer", "admin")),
):
    notification = db.get(Notification, notification_id)
    if notification is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    if notification.kind != "public_alert":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only public alert drafts require approval")
    if notification.approval_state != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Notification is already '{notification.approval_state}' and cannot be approved",
        )
    now = datetime.now(timezone.utc)
    notification.approval_state = "approved"
    notification.approved_by = user.email
    notification.approved_at = now
    if notification.channel == "in_app":
        notification.delivery_state = "delivered"
        notification.delivered_at = now
    else:
        # Email/SMS delivery is only attempted when external credentials/channels are configured.
        notification.delivery_state = "queued"
    record_audit(
        db,
        actor_id=user.id,
        actor_name=user.email,
        action="alert.approved",
        target_type="notification",
        target_id=notification.id,
        reason=(payload.reason if payload else None),
        details={"incident_id": notification.incident_id, "channel": notification.channel, "title": notification.title},
    )
    db.commit()
    db.refresh(notification)
    await emit_incident_event(
        "alert.approved",
        f"Public alert approved: {notification.title}",
        incident_id=notification.incident_id,
        details={"notification_id": notification.id, "approved_by": user.email, "requires_approval": False},
    )
    return notification


@router.post("/{notification_id}/reject", response_model=NotificationOut)
async def reject_notification(
    notification_id: str,
    payload: NotificationDecision | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("reviewer", "admin")),
):
    notification = db.get(Notification, notification_id)
    if notification is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    if notification.kind != "public_alert":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only public alert drafts can be rejected here")
    if notification.approval_state != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Notification is already '{notification.approval_state}' and cannot be rejected",
        )
    reason = (payload.reason if payload else None) or (payload.reason if payload else None)
    if not reason or len(reason.strip()) < 3:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A rejection reason is required")
    notification.approval_state = "rejected"
    notification.delivery_state = "not_sent"
    notification.approved_by = user.email
    notification.approved_at = datetime.now(timezone.utc)
    record_audit(
        db,
        actor_id=user.id,
        actor_name=user.email,
        action="alert.rejected",
        target_type="notification",
        target_id=notification.id,
        reason=reason.strip(),
        details={"incident_id": notification.incident_id, "title": notification.title},
    )
    db.commit()
    db.refresh(notification)
    await emit_incident_event(
        "alert.rejected",
        f"Public alert rejected: {notification.title}",
        incident_id=notification.incident_id,
        details={"notification_id": notification.id, "rejected_by": user.email},
    )
    return notification
