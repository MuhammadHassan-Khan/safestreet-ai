"""Agent execution wrapper: timeout, retry-on-transient-only, validation, persistence and events."""

from __future__ import annotations

import asyncio
import time
import uuid
from datetime import datetime, timezone
from typing import Awaitable, Callable

from pydantic import ValidationError as PydanticValidationError

from app.agents.context import AgentValidationError, TransientAgentError
from app.core.config import get_settings
from app.core.constants import AGENT_DEFINITIONS, utcnow
from app.core.logging import get_logger
from app.database.session import SessionLocal
from app.models.entities import AgentExecution
from app.schemas.schemas import AgentResult
from app.services.events import emit_agent_event

logger = get_logger(__name__)

AgentFunc = Callable[[], Awaitable[AgentResult]]


async def execute_agent(
    *,
    agent_id: str,
    workflow_id: str,
    incident_id: str,
    func: AgentFunc,
    retries: int | None = None,
    timeout: float | None = None,
) -> AgentResult:
    settings = get_settings()
    definition = AGENT_DEFINITIONS.get(agent_id, {"name": agent_id})
    max_retries = settings.agent_max_retries if retries is None else retries
    timeout_s = settings.agent_timeout_seconds if timeout is None else timeout
    execution_id = str(uuid.uuid4())
    started_at = utcnow()

    with SessionLocal() as db:
        db.add(
            AgentExecution(
                id=execution_id,
                workflow_id=workflow_id,
                incident_id=incident_id,
                agent_id=agent_id,
                agent_name=definition["name"],
                status="running",
                started_at=started_at,
                attempt=1,
            )
        )
        db.commit()
        await emit_agent_event(
            db,
            "agent.started",
            f"{definition['name']} started",
            workflow_id=workflow_id,
            incident_id=incident_id,
            agent_id=agent_id,
            execution_id=execution_id,
        )

    result: AgentResult | None = None
    error_summary: str | None = None
    attempts_used = 0
    clock = time.perf_counter()

    for attempt in range(1, max_retries + 2):
        attempts_used = attempt
        retryable = True
        try:
            raw = await asyncio.wait_for(func(), timeout=timeout_s)
            if not isinstance(raw, AgentResult):
                raise AgentValidationError("Agent returned a non-AgentResult payload")
            if raw.agent_id != agent_id:
                raise AgentValidationError(
                    f"Agent result id mismatch: expected {agent_id!r}, got {raw.agent_id!r}"
                )
            # Re-validate through Pydantic (guards against mutated/untyped objects).
            result = AgentResult.model_validate(raw.model_dump())
            error_summary = None
            break
        except PydanticValidationError as exc:
            error_summary = f"Invalid agent output: {exc.errors()[:2]}"
            retryable = False
        except asyncio.TimeoutError:
            error_summary = f"Timed out after {timeout_s}s"
            retryable = True
        except AgentValidationError as exc:
            error_summary = f"Invalid agent output: {exc}"
            retryable = False
        except TransientAgentError as exc:
            error_summary = str(exc)
            retryable = True
        except Exception as exc:  # unexpected provider/runtime failure: treat as transient
            logger.exception("Agent %s crashed", agent_id)
            error_summary = f"Unexpected agent error: {exc}"
            retryable = True

        if not retryable or attempt > max_retries:
            break
        with SessionLocal() as db:
            await emit_agent_event(
                db,
                "agent.retrying",
                f"{definition['name']} retrying (attempt {attempt + 1} of {max_retries + 1}) after: {error_summary}",
                workflow_id=workflow_id,
                incident_id=incident_id,
                agent_id=agent_id,
                execution_id=execution_id,
                details={"attempt": attempt + 1, "error": error_summary},
            )
        await asyncio.sleep(settings.agent_retry_backoff_seconds * attempt)

    duration_ms = int((time.perf_counter() - clock) * 1000)
    ended_at = datetime.now(timezone.utc)

    if result is None:
        result = AgentResult(
            agent_id=agent_id,
            status="failed",
            summary=f"{definition['name']} failed: {error_summary}",
            data={},
            confidence=0.0,
            error=error_summary,
        )

    with SessionLocal() as db:
        execution = db.get(AgentExecution, execution_id)
        if execution is not None:
            execution.status = result.status
            execution.ended_at = ended_at
            execution.duration_ms = duration_ms
            execution.error_summary = result.error
            execution.attempt = attempts_used
            execution.result = result.model_dump(mode="json")
        event_type = "agent.completed" if result.status == "completed" else "agent.failed"
        await emit_agent_event(
            db,
            event_type,
            result.summary,
            workflow_id=workflow_id,
            incident_id=incident_id,
            agent_id=agent_id,
            execution_id=execution_id,
            details={
                "status": result.status,
                "confidence": result.confidence,
                "attempts": attempts_used,
                "duration_ms": duration_ms,
                "error": result.error,
            },
        )

    return result


async def record_skipped_agent(*, agent_id: str, workflow_id: str, incident_id: str, reason: str) -> AgentResult:
    definition = AGENT_DEFINITIONS.get(agent_id, {"name": agent_id})
    execution_id = str(uuid.uuid4())
    now = utcnow()
    result = AgentResult(
        agent_id=agent_id, status="skipped", summary=f"{definition['name']} skipped: {reason}", data={"skipped_reason": reason}, confidence=0.0
    )
    with SessionLocal() as db:
        db.add(
            AgentExecution(
                id=execution_id,
                workflow_id=workflow_id,
                incident_id=incident_id,
                agent_id=agent_id,
                agent_name=definition["name"],
                status="skipped",
                started_at=now,
                ended_at=now,
                duration_ms=0,
                result=result.model_dump(mode="json"),
            )
        )
        db.commit()
        await emit_agent_event(
            db,
            "agent.skipped",
            result.summary,
            workflow_id=workflow_id,
            incident_id=incident_id,
            agent_id=agent_id,
            execution_id=execution_id,
            details={"status": "skipped", "reason": reason},
        )
    return result
