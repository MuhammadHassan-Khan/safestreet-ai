"""Shared agent execution contracts and context."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any


class TransientAgentError(RuntimeError):
    """Retryable failure, e.g. provider timeout or 5xx/429."""


class AgentValidationError(ValueError):
    """Non-retryable failure: malformed/invalid agent output."""


@dataclass
class AgentContext:
    incident_id: str
    tracking_id: str
    category: str
    description: str
    latitude: float
    longitude: float
    area: str | None = None
    created_at: datetime | None = None
    has_image: bool = False
    image: dict[str, Any] | None = None
    reporter_is_authenticated: bool = False
    prior: dict[str, Any] = field(default_factory=dict)
