"""Typed Pydantic request/response and agent-result contracts."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.constants import CATEGORIES, STATUSES


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --------------------------------------------------------------------------- auth
class UserRegister(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=255, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(min_length=8, max_length=128)


class UserLogin(BaseModel):
    email: str
    password: str


class RoleOut(ORMModel):
    id: int
    name: str
    permissions: list[str] = []


class UserOut(ORMModel):
    id: str
    name: str
    email: str
    role: RoleOut
    created_at: datetime


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ----------------------------------------------------------------------- incidents
class IncidentCreate(BaseModel):
    category: str
    description: str = Field(min_length=10, max_length=2000)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    area: str | None = Field(default=None, max_length=120)
    reporter_contact: str | None = Field(default=None, max_length=160)

    @field_validator("category")
    @classmethod
    def valid_category(cls, v: str) -> str:
        if v not in CATEGORIES:
            raise ValueError(f"category must be one of: {', '.join(CATEGORIES)}")
        return v

    @field_validator("description")
    @classmethod
    def clean_description(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 10:
            raise ValueError("description must contain at least 10 non-whitespace characters")
        return cleaned


class IncidentLocationOut(ORMModel):
    latitude: float
    longitude: float
    public_latitude: float
    public_longitude: float
    area: str | None = None
    zone_name: str | None = None
    is_within_city: bool = True


class IncidentLocationPublic(BaseModel):
    """Coarsened public location: never contains exact private coordinates."""

    public_latitude: float
    public_longitude: float
    area: str | None = None
    zone_name: str | None = None


class IncidentImageOut(ORMModel):
    id: str
    mime_type: str
    size_bytes: int
    original_name: str | None = None
    created_at: datetime


class VerificationOut(ORMModel):
    id: str
    status: str
    rationale: str
    actor: str
    created_at: datetime


class RiskAssessmentOut(ORMModel):
    id: str
    level: str
    score: float
    confidence: float
    rationale: list = []
    evidence: dict = {}
    rule_version: str
    next_action: str
    created_at: datetime


class IncidentSummary(BaseModel):
    id: str
    tracking_id: str
    category: str
    description: str
    status: str
    source: str
    is_synthetic: bool
    risk_level: str | None = None
    risk_score: float | None = None
    verification_status: str | None = None
    location: IncidentLocationPublic | None = None
    created_at: datetime
    updated_at: datetime
    has_image: bool = False
    is_public: bool = True


class IncidentAdminSummary(IncidentSummary):
    is_public: bool = False
    assigned_to: str | None = None
    assigned_to_name: str | None = None
    reporter_contact: str | None = None


class IncidentDetail(IncidentAdminSummary):
    location: IncidentLocationOut | None = None  # type: ignore[assignment]
    images: list[IncidentImageOut] = []
    verifications: list[VerificationOut] = []
    risk_assessment: RiskAssessmentOut | None = None
    workflow_id: str | None = None


class IncidentStatusUpdate(BaseModel):
    status: str
    reason: str | None = Field(default=None, max_length=1000)

    @field_validator("status")
    @classmethod
    def valid_status(cls, v: str) -> str:
        if v not in STATUSES:
            raise ValueError(f"status must be one of: {', '.join(STATUSES)}")
        return v


class VerifyRequest(BaseModel):
    status: Literal["verified", "partially_verified", "unverified", "needs_human_review"]
    rationale: str = Field(min_length=5, max_length=2000)


class AssignRequest(BaseModel):
    assignee_id: str


# ------------------------------------------------------------------------ agents
class AgentExecutionOut(ORMModel):
    id: str
    workflow_id: str
    incident_id: str
    agent_id: str
    agent_name: str
    status: str
    started_at: datetime
    ended_at: datetime | None = None
    duration_ms: int | None = None
    error_summary: str | None = None
    attempt: int = 1
    result: dict = {}


class AgentLogOut(ORMModel):
    id: str
    execution_id: str | None = None
    workflow_id: str | None = None
    incident_id: str | None = None
    agent_id: str | None = None
    event_type: str
    message: str
    details: dict = {}
    created_at: datetime


class AgentStatusOut(BaseModel):
    id: str
    name: str
    role: str
    tier: str
    optional: bool
    state: str  # idle|running|completed|failed|waiting_approval
    last_run_at: datetime | None = None
    last_incident_id: str | None = None
    last_message: str | None = None
    total_runs: int = 0
    failed_runs: int = 0


class AgentResult(BaseModel):
    """Contract returned by every specialized agent."""

    agent_id: str
    status: Literal["completed", "failed", "skipped"]
    summary: str
    data: dict[str, Any] = Field(default_factory=dict)
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    error: str | None = None


# ------------------------------------------------------------------- notifications
class NotificationOut(ORMModel):
    id: str
    incident_id: str | None = None
    recipient_role: str
    channel: str
    kind: str
    title: str
    message: str
    approval_state: str
    delivery_state: str
    created_by: str
    approved_by: str | None = None
    approved_at: datetime | None = None
    delivered_at: datetime | None = None
    created_at: datetime
    details: dict = {}


class NotificationCreate(BaseModel):
    incident_id: str | None = None
    recipient_role: str = "admin"
    channel: Literal["in_app", "email", "sms"] = "in_app"
    kind: Literal["internal", "public_alert"] = "internal"
    title: str = Field(min_length=3, max_length=200)
    message: str = Field(min_length=5, max_length=4000)


class NotificationDecision(BaseModel):
    reason: str | None = Field(default=None, max_length=1000)


class AuditLogOut(ORMModel):
    id: str
    actor_name: str
    action: str
    target_type: str
    target_id: str | None = None
    reason: str | None = None
    details: dict = {}
    created_at: datetime
