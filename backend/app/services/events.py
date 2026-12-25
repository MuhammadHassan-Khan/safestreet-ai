"""Real-time event bus for agent lifecycle and incident updates (WebSocket fan-out)."""

from __future__ import annotations

import asyncio
import json
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket

from app.core.logging import get_logger
from app.database.session import SessionLocal
from app.models.entities import AgentLog

logger = get_logger(__name__)


def _iso_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class ConnectionManager:
    def __init__(self) -> None:
        self._connections: set[WebSocket] = set()
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections.add(websocket)

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections.discard(websocket)

    @property
    def count(self) -> int:
        return len(self._connections)

    async def broadcast(self, payload: dict[str, Any]) -> int:
        message = json.dumps(payload, default=str)
        async with self._lock:
            targets = list(self._connections)
        delivered = 0
        for ws in targets:
            try:
                await ws.send_text(message)
                delivered += 1
            except Exception:  # disconnected / broken client
                await self.disconnect(ws)
        return delivered


class EventBus:
    def __init__(self) -> None:
        self.agents = ConnectionManager()
        self.incidents = ConnectionManager()

    async def publish_agent_event(self, payload: dict[str, Any]) -> int:
        return await self.agents.broadcast(payload)

    async def publish_incident_event(self, payload: dict[str, Any]) -> int:
        return await self.incidents.broadcast(payload)


bus = EventBus()


def build_event(
    event_type: str,
    message: str,
    *,
    workflow_id: str | None = None,
    incident_id: str | None = None,
    agent_id: str | None = None,
    execution_id: str | None = None,
    details: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Every event carries an event ID, type, timestamp, correlation/workflow ID and IDs."""
    return {
        "event_id": str(uuid.uuid4()),
        "type": event_type,
        "message": message,
        "timestamp": _iso_now(),
        "workflow_id": workflow_id,
        "correlation_id": workflow_id,
        "incident_id": incident_id,
        "agent_id": agent_id,
        "execution_id": execution_id,
        "details": details or {},
    }


async def emit_agent_event(
    db,
    event_type: str,
    message: str,
    *,
    workflow_id: str | None = None,
    incident_id: str | None = None,
    agent_id: str | None = None,
    execution_id: str | None = None,
    details: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Persist an AgentLog row and broadcast the matching WebSocket event."""
    event = build_event(
        event_type,
        message,
        workflow_id=workflow_id,
        incident_id=incident_id,
        agent_id=agent_id,
        execution_id=execution_id,
        details=details,
    )
    try:
        db.add(
            AgentLog(
                execution_id=execution_id,
                workflow_id=workflow_id,
                incident_id=incident_id,
                agent_id=agent_id,
                event_type=event_type,
                message=message,
                details=details or {},
            )
        )
        db.commit()
    except Exception as exc:  # logging must never break the workflow
        db.rollback()
        logger.warning("Failed to persist agent log: %s", exc)
    try:
        await bus.publish_agent_event(event)
    except Exception as exc:  # pragma: no cover - broadcast failures are non-fatal
        logger.warning("Failed to broadcast agent event: %s", exc)
    return event


async def emit_incident_event(
    event_type: str,
    message: str,
    *,
    incident_id: str | None = None,
    workflow_id: str | None = None,
    details: dict[str, Any] | None = None,
) -> dict[str, Any]:
    event = build_event(
        event_type, message, workflow_id=workflow_id, incident_id=incident_id, details=details
    )
    try:
        await bus.publish_incident_event(event)
    except Exception as exc:  # pragma: no cover
        logger.warning("Failed to broadcast incident event: %s", exc)
    return event


def log_activity(
    event_type: str,
    message: str,
    *,
    workflow_id: str | None = None,
    incident_id: str | None = None,
    agent_id: str | None = None,
    execution_id: str | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    """Persist an agent log without broadcasting (safe from worker threads)."""
    with SessionLocal() as db:
        db.add(
            AgentLog(
                execution_id=execution_id,
                workflow_id=workflow_id,
                incident_id=incident_id,
                agent_id=agent_id,
                event_type=event_type,
                message=message,
                details=details or {},
            )
        )
        db.commit()
