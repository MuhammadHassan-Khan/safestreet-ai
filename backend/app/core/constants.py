"""Shared domain constants (categories, statuses, roles, risk levels)."""

from __future__ import annotations

from datetime import datetime, timezone

ROLES = ("citizen", "reviewer", "admin")
ROLE_PERMISSIONS = {
    "citizen": ["incident:create", "incident:read", "notification:read"],
    "reviewer": [
        "incident:create",
        "incident:read",
        "incident:review",
        "incident:verify",
        "alert:approve",
        "audit:read",
        "notification:read",
    ],
    "admin": [
        "incident:create",
        "incident:read",
        "incident:review",
        "incident:verify",
        "incident:assign",
        "incident:delete",
        "alert:approve",
        "audit:read",
        "notification:read",
        "notification:create",
        "user:manage",
    ],
}

CATEGORIES: dict[str, dict] = {
    "road_hazard": {"label": "Road Hazard", "base_risk": 30},
    "street_lighting": {"label": "Street Lighting", "base_risk": 15},
    "infrastructure": {"label": "Infrastructure Damage", "base_risk": 25},
    "traffic_violation": {"label": "Traffic Violation", "base_risk": 25},
    "public_safety": {"label": "Public Safety", "base_risk": 45},
    "fire_smoke": {"label": "Fire / Smoke", "base_risk": 55},
    "medical_emergency": {"label": "Medical Emergency", "base_risk": 60},
    "flooding": {"label": "Flooding / Waterlogging", "base_risk": 45},
    "other": {"label": "Other", "base_risk": 20},
}

STATUSES = (
    "submitted",
    "under_review",
    "needs_info",
    "approved",
    "in_progress",
    "resolved",
    "rejected",
    "closed",
)

STATUS_LABELS = {
    "submitted": "Submitted",
    "under_review": "Under Review",
    "needs_info": "Needs Info",
    "approved": "Approved",
    "in_progress": "In Progress",
    "resolved": "Resolved",
    "rejected": "Rejected",
    "closed": "Closed",
}

# Allowed manual status transitions. Workflow may move submitted -> under_review/needs_info.
STATUS_TRANSITIONS: dict[str, set[str]] = {
    "submitted": {"under_review", "needs_info", "rejected", "closed"},
    "under_review": {"approved", "rejected", "needs_info", "in_progress", "closed"},
    "needs_info": {"under_review", "under_review", "rejected", "closed"},
    "approved": {"in_progress", "resolved", "closed"},
    "in_progress": {"resolved", "closed"},
    "resolved": {"closed", "under_review"},
    "rejected": {"closed", "under_review"},
    "closed": {"under_review"},
}

RISK_LEVELS = ("low", "medium", "high", "critical")
RISK_BANDS = ((75, "critical"), (55, "high"), (35, "medium"), (0, "low"))

VERIFICATION_STATUSES = ("verified", "partially_verified", "unverified", "needs_human_review")

AGENT_IDS = (
    "orchestrator",
    "classification",
    "image_analysis",
    "verification",
    "geospatial",
    "risk_assessment",
    "safety_compliance",
    "emergency_response",
    "notification",
)

AGENT_DEFINITIONS = {
    "orchestrator": {
        "name": "Master Orchestrator",
        "role": "Plans, dispatches, coordinates, aggregates and records the workflow",
        "tier": "core",
        "optional": False,
    },
    "classification": {
        "name": "Incident Classification",
        "role": "Classifies the report and extracts structured details",
        "tier": "core",
        "optional": False,
    },
    "image_analysis": {
        "name": "Image Analysis",
        "role": "Inspects optional image evidence and reports limitations",
        "tier": "optional",
        "optional": True,
    },
    "verification": {
        "name": "Report Verification",
        "role": "Checks completeness, duplicates, consistency and corroboration",
        "tier": "core",
        "optional": False,
    },
    "geospatial": {
        "name": "Geospatial Intelligence",
        "role": "Validates coordinates, finds nearby reports and resolves the Karachi zone",
        "tier": "core",
        "optional": False,
    },
    "risk_assessment": {
        "name": "Risk Assessment",
        "role": "Applies transparent deterministic rules to estimate urgency",
        "tier": "core",
        "optional": False,
    },
    "safety_compliance": {
        "name": "Safety & Compliance",
        "role": "Validates evidence, privacy, confidence and action permissions",
        "tier": "core",
        "optional": False,
    },
    "emergency_response": {
        "name": "Emergency Response",
        "role": "Drafts response recommendations and localized public warning copy",
        "tier": "optional",
        "optional": True,
    },
    "notification": {
        "name": "Notification",
        "role": "Prepares and tracks in-app and approval-gated alert notifications",
        "tier": "core",
        "optional": False,
    },
}

# Karachi bounding box and named zones (approximate circles: center lat, lng, radius km)
KARACHI_BOUNDS = {"min_lat": 24.65, "max_lat": 25.25, "min_lng": 66.65, "max_lng": 67.55}

KARACHI_ZONES: list[dict] = [
    {"name": "Saddar", "lat": 24.8607, "lng": 67.0011, "radius_km": 3.0},
    {"name": "Clifton", "lat": 24.8138, "lng": 67.0300, "radius_km": 3.2},
    {"name": "DHA", "lat": 24.8000, "lng": 67.0600, "radius_km": 4.0},
    {"name": "Gulshan-e-Iqbal", "lat": 24.9200, "lng": 67.0822, "radius_km": 4.0},
    {"name": "North Nazimabad", "lat": 24.9350, "lng": 67.0350, "radius_km": 3.5},
    {"name": "Nazimabad", "lat": 24.9100, "lng": 67.0300, "radius_km": 3.0},
    {"name": "Korangi", "lat": 24.8300, "lng": 67.1400, "radius_km": 5.0},
    {"name": "Landhi", "lat": 24.8500, "lng": 67.1800, "radius_km": 4.0},
    {"name": "Malir", "lat": 24.8900, "lng": 67.2000, "radius_km": 5.0},
    {"name": "Lyari", "lat": 24.8700, "lng": 66.9900, "radius_km": 2.5},
    {"name": "Gulistan-e-Johar", "lat": 24.9200, "lng": 67.1300, "radius_km": 3.5},
    {"name": "Orangi", "lat": 24.9500, "lng": 66.9800, "radius_km": 4.5},
    {"name": "Baldia", "lat": 24.9100, "lng": 66.9700, "radius_km": 3.0},
    {"name": "University Road", "lat": 24.9400, "lng": 67.1200, "radius_km": 3.0},
    {"name": "Keamari", "lat": 24.8400, "lng": 66.9900, "radius_km": 4.0},
]

PUBLIC_LOCATION_STEP = 0.005  # ~550m grid for general reports
SENSITIVE_LOCATION_STEP = 0.01  # ~1.1km grid for sensitive categories (public safety / medical)
SENSITIVE_CATEGORIES = ("public_safety", "medical_emergency")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)
