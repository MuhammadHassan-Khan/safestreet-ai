from __future__ import annotations

import jwt
from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.core.config import get_settings
from app.core.security import decode_access_token
from app.core.logging import get_logger
from app.database.session import SessionLocal
from app.models.entities import User
from app.services.events import bus, build_event

router = APIRouter(tags=["websockets"])
logger = get_logger(__name__)


def _authorize(token: str | None) -> tuple[bool, dict]:
    """Returns (allowed, client_info). Demo Mode permits anonymous read-only subscribers."""
    settings = get_settings()
    if token:
        try:
            payload = decode_access_token(token)
        except jwt.PyJWTError:
            return False, {"reason": "invalid_token"}
        if payload.get("type") != "access":
            return False, {"reason": "invalid_token_type"}
        with SessionLocal() as db:
            user = db.get(User, payload.get("sub"))
            if user is None or not user.is_active:
                return False, {"reason": "user_inactive"}
            return True, {"role": user.role.name, "email": user.email}
    if settings.demo_mode:
        return True, {"role": "demo_anonymous"}
    return False, {"reason": "authentication_required"}


async def _serve(websocket: WebSocket, channel: str, token: str | None) -> None:
    allowed, info = _authorize(token)
    if not allowed:
        await websocket.close(code=4401)
        return
    manager = bus.agents if channel == "agents" else bus.incidents
    await manager.connect(websocket)
    try:
        await websocket.send_json(
            build_event(
                "connection.established",
                f"Subscribed to {channel} events",
                details={"channel": channel, "client": info, "demo_mode": get_settings().demo_mode},
            )
        )
        while True:
            # Client messages are only used to keep the connection alive; no commands are accepted.
            text = await websocket.receive_text()
            if text == "ping":
                await websocket.send_json(build_event("pong", "pong"))
    except WebSocketDisconnect:
        pass
    except Exception as exc:  # pragma: no cover - broken transport
        logger.info("WebSocket %s closed: %s", channel, exc)
    finally:
        await manager.disconnect(websocket)


@router.websocket("/ws/agents")
async def agents_stream(websocket: WebSocket, token: str | None = Query(default=None)):
    await _serve(websocket, "agents", token)


@router.websocket("/ws/incidents")
async def incidents_stream(websocket: WebSocket, token: str | None = Query(default=None)):
    await _serve(websocket, "incidents", token)
