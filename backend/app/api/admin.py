from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.database.session import get_db
from app.models.entities import AuditLog, User
from app.schemas.schemas import AuditLogOut, RoleOut, UserOut

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/audit-logs", response_model=list[AuditLogOut])
def audit_logs(
    limit: int = Query(default=100, ge=1, le=300),
    action: str | None = None,
    target_type: str | None = None,
    target_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("reviewer", "admin")),
):
    stmt = select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)
    if action:
        stmt = stmt.where(AuditLog.action == action)
    if target_type:
        stmt = stmt.where(AuditLog.target_type == target_type)
    if target_id:
        stmt = stmt.where(AuditLog.target_id == target_id)
    return list(db.scalars(stmt).all())


@router.get("/users")
def list_users(db: Session = Depends(get_db), user: User = Depends(require_roles("reviewer", "admin"))):
    users = db.scalars(select(User).order_by(User.name.asc())).all()
    return [
        {"id": u.id, "name": u.name, "email": u.email, "role": RoleOut.model_validate(u.role).model_dump(), "created_at": u.created_at}
        for u in users
    ]
