"""Incident serialization helpers that enforce the public/private data boundary."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select

from app.models.entities import Incident, User, WorkflowRun
from app.schemas.schemas import (
    IncidentImageOut,
    RiskAssessmentOut,
    VerificationOut,
)


def latest_risk(incident: Incident):
    return incident.risk_assessments[-1] if incident.risk_assessments else None


def latest_verification(incident: Incident):
    return incident.verifications[-1] if incident.verifications else None


def _public_location(incident: Incident) -> dict[str, Any] | None:
    loc = incident.location
    if loc is None:
        return None
    return {
        "public_latitude": loc.public_latitude,
        "public_longitude": loc.public_longitude,
        "area": loc.area,
        "zone_name": loc.zone_name,
    }


def incident_public_summary(incident: Incident) -> dict[str, Any]:
    """Public view: coarsened location only, no reporter data, no exact coordinates."""
    risk = latest_risk(incident)
    verification = latest_verification(incident)
    return {
        "id": incident.id,
        "tracking_id": incident.tracking_id,
        "category": incident.category,
        "description": incident.description,
        "status": incident.status,
        "source": incident.source,
        "is_synthetic": incident.is_synthetic,
        "risk_level": risk.level if risk else None,
        "risk_score": risk.score if risk else None,
        "verification_status": verification.status if verification else None,
        "location": _public_location(incident),
        "created_at": incident.created_at,
        "updated_at": incident.updated_at,
        "has_image": bool(incident.images),
        "is_public": True,
    }


def incident_staff_summary(incident: Incident) -> dict[str, Any]:
    data = incident_public_summary(incident)
    data.update(
        {
            "is_public": False,
            "assigned_to": incident.assigned_to,
            "assigned_to_name": None,
            "reporter_contact": incident.reporter_contact,
        }
    )
    return data


def _risk_dict(incident: Incident) -> dict[str, Any] | None:
    risk = latest_risk(incident)
    if risk is None:
        return None
    return RiskAssessmentOut.model_validate(risk).model_dump(mode="json")


def incident_public_detail(incident: Incident, workflow_id: str | None) -> dict[str, Any]:
    data = incident_public_summary(incident)
    data.update(
        {
            "location": _public_location(incident),
            "images": [IncidentImageOut.model_validate(i).model_dump(mode="json") for i in incident.images],
            "verifications": [VerificationOut.model_validate(v).model_dump(mode="json") for v in incident.verifications],
            "risk_assessment": _risk_dict(incident),
            "workflow_id": workflow_id,
        }
    )
    return data


def incident_staff_detail(db, incident: Incident) -> dict[str, Any]:
    data = incident_public_summary(incident)
    loc = incident.location
    risk = latest_risk(incident)
    assignee_name = None
    if incident.assigned_to:
        assignee = db.get(User, incident.assigned_to)
        assignee_name = assignee.name if assignee else None
    workflow = db.scalar(
        select(WorkflowRun).where(WorkflowRun.incident_id == incident.id).order_by(WorkflowRun.started_at.desc())
    )
    data.update(
        {
            "is_public": False,
            "assigned_to": incident.assigned_to,
            "assigned_to_name": assignee_name,
            "reporter_contact": incident.reporter_contact,
            "location": (
                {
                    "latitude": loc.latitude,
                    "longitude": loc.longitude,
                    "public_latitude": loc.public_latitude,
                    "public_longitude": loc.public_longitude,
                    "area": loc.area,
                    "zone_name": loc.zone_name,
                    "is_within_city": loc.is_within_city,
                }
                if loc
                else None
            ),
            "images": [IncidentImageOut.model_validate(i).model_dump(mode="json") for i in incident.images],
            "verifications": [VerificationOut.model_validate(v).model_dump(mode="json") for v in incident.verifications],
            "risk_assessment": _risk_dict(incident),
            "workflow_id": workflow.id if workflow else None,
        }
    )
    return data
