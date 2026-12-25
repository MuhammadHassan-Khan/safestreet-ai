from __future__ import annotations

from typing import Any

from app.models.entities import AuditLog


def record_audit(
    db,
    *,
    actor_id: str | None,
    actor_name: str,
    action: str,
    target_type: str,
    target_id: str | None = None,
    reason: str | None = None,
    details: dict[str, Any] | None = None,
) -> AuditLog:
    entry = AuditLog(
        actor_id=actor_id,
        actor_name=actor_name,
        action=action,
        target_type=target_type,
        target_id=target_id,
        reason=reason,
        details=details or {},
    )
    db.add(entry)
    return entry
