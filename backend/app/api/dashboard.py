from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user_optional, is_staff
from app.core.config import get_settings
from app.core.constants import CATEGORIES, STATUS_LABELS, STATUSES, utcnow
from app.database.session import get_db
from app.models.entities import Incident, Notification, User
from app.schemas.schemas import IncidentSummary
from app.services.serializers import incident_public_summary, latest_risk, latest_verification

router = APIRouter(prefix="/api", tags=["dashboard"])

_ACTIVE_EXCLUDED = {"resolved", "rejected", "closed"}
_RISK_WEIGHTS = {"critical": 8.0, "high": 5.0, "medium": 2.5, "low": 1.0}


def _all_incidents(db: Session) -> list[Incident]:
    stmt = (
        select(Incident)
        .options(
            selectinload(Incident.location),
            selectinload(Incident.images),
            selectinload(Incident.verifications),
            selectinload(Incident.risk_assessments),
        )
        .order_by(Incident.created_at.desc())
    )
    return list(db.scalars(stmt).unique().all())


def compute_safety_index(incidents: list[Incident]) -> dict:
    """Transparent, rule-based community safety index (0-100). Not a validated predictive score."""
    penalty = 0.0
    active = 0
    for incident in incidents:
        if incident.status in _ACTIVE_EXCLUDED:
            continue
        active += 1
        risk = latest_risk(incident)
        level = risk.level if risk else "low"
        penalty += _RISK_WEIGHTS.get(level, 1.0)
    index = max(0, min(100, round(100 - penalty)))
    if active == 0:
        band = "stable"
    elif index >= 80:
        band = "safe"
    elif index >= 60:
        band = "watch"
    elif index >= 40:
        band = "elevated"
    else:
        band = "critical"
    return {
        "index": index,
        "band": band,
        "active_incidents": active,
        "penalty": round(penalty, 1),
        "formula": "100 minus weighted active incidents (critical 8, high 5, medium 2.5, low 1); clamped 0-100",
        "validated_model": False,
    }


@router.get("/dashboard")
def dashboard(db: Session = Depends(get_db)):
    settings = get_settings()
    incidents = _all_incidents(db)
    total = len(incidents)

    active = [i for i in incidents if i.status not in _ACTIVE_EXCLUDED]
    critical = [i for i in active if (latest_risk(i).level if latest_risk(i) else None) in ("critical", "high")]
    resolved = [i for i in incidents if i.status == "resolved"]
    pending_alerts = db.scalar(
        select(func.count(Notification.id)).where(Notification.kind == "public_alert", Notification.approval_state == "pending")
    ) or 0
    safety_index = compute_safety_index(incidents)

    category_counts = Counter(i.category for i in incidents)
    status_counts = Counter(i.status for i in incidents)
    risk_counts = Counter((latest_risk(i).level if latest_risk(i) else "unassessed") for i in incidents)

    # 7-day trend of created reports
    today = utcnow().date()
    daily = Counter(i.created_at.date() for i in incidents)
    trend = [
        {"date": (today - timedelta(days=offset)).isoformat(), "count": daily.get(today - timedelta(days=offset), 0)}
        for offset in range(6, -1, -1)
    ]

    return {
        "demo_mode": settings.demo_mode,
        "data_label": "Demo Mode · synthetic demo data included" if settings.demo_mode else "Live data",
        "generated_at": utcnow().isoformat(),
        "kpis": {
            "total_reports": total,
            "critical_incidents": len(critical),
            "resolved_reports": len(resolved),
            "community_safety_index": safety_index["index"],
            "open_reports": len(active),
            "pending_alerts": pending_alerts,
            "synthetic_reports": sum(1 for i in incidents if i.is_synthetic),
            "real_reports": sum(1 for i in incidents if not i.is_synthetic),
        },
        "safety_index": safety_index,
        "category_breakdown": [
            {"category": c, "label": CATEGORIES.get(c, {}).get("label", c), "count": category_counts.get(c, 0)} for c in CATEGORIES
        ],
        "status_breakdown": [
            {"status": s, "label": STATUS_LABELS.get(s, s), "count": status_counts.get(s, 0)} for s in STATUSES
        ],
        "risk_breakdown": [
            {"level": level, "count": risk_counts.get(level, 0)} for level in ("critical", "high", "medium", "low", "unassessed")
        ],
        "trend": trend,
        "recent_incidents": [incident_public_summary(i) for i in incidents[:6]],
    }


@router.get("/map/incidents")
def map_incidents(
    category: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    risk_level: str | None = None,
    days: int | None = Query(default=None, ge=1, le=365),
    include_synthetic: bool = True,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_current_user_optional),
):
    """Public map feed. Coordinates are ALWAYS the coarsened public location, never exact."""
    incidents = _all_incidents(db)
    cutoff = utcnow() - timedelta(days=days) if days else None
    markers = []
    for incident in incidents:
        if category and incident.category != category:
            continue
        if status_filter and incident.status != status_filter:
            continue
        risk = latest_risk(incident)
        if risk_level and (risk.level if risk else None) != risk_level:
            continue
        if not include_synthetic and incident.is_synthetic:
            continue
        if cutoff is not None:
            created = incident.created_at if incident.created_at.tzinfo else incident.created_at.replace(tzinfo=timezone.utc)
            if created < cutoff:
                continue
        loc = incident.location
        if loc is None or not loc.is_within_city:
            continue
        markers.append(
            {
                "id": incident.id,
                "tracking_id": incident.tracking_id,
                "category": incident.category,
                "status": incident.status,
                "risk_level": risk.level if risk else None,
                "risk_score": risk.score if risk else None,
                "latitude": loc.public_latitude,
                "longitude": loc.public_longitude,
                "area": loc.area,
                "zone_name": loc.zone_name,
                "description": incident.description[:140] + ("…" if len(incident.description) > 140 else ""),
                "is_synthetic": incident.is_synthetic,
                "created_at": incident.created_at,
                "has_image": bool(incident.images),
            }
        )
    return {"count": len(markers), "location_precision": "coarsened_public_grid", "markers": markers}


@router.get("/analytics/overview")
def analytics_overview(db: Session = Depends(get_db)):
    incidents = _all_incidents(db)
    category_counts = Counter(i.category for i in incidents)
    status_counts = Counter(i.status for i in incidents)
    zone_counts = Counter((i.location.zone_name or i.location.area or "Unmapped") for i in incidents if i.location)
    risk_counts = Counter((latest_risk(i).level if latest_risk(i) else "unassessed") for i in incidents)
    verification_counts = Counter()
    for i in incidents:
        v = latest_verification(i)
        verification_counts[v.status if v else "unverified"] += 1

    resolution_hours = []
    for i in incidents:
        if i.closed_at and i.status in ("resolved", "closed"):
            closed = i.closed_at if i.closed_at.tzinfo else i.closed_at.replace(tzinfo=timezone.utc)
            created = i.created_at if i.created_at.tzinfo else i.created_at.replace(tzinfo=timezone.utc)
            resolution_hours.append(max(0.0, (closed - created).total_seconds() / 3600))
    avg_resolution = round(sum(resolution_hours) / len(resolution_hours), 1) if resolution_hours else None

    total = len(incidents)
    exact = sum(1 for i in incidents if i.is_synthetic)
    return {
        "total_reports": total,
        "synthetic_reports": exact,
        "real_reports": total - exact,
        "community_safety_index": compute_safety_index(incidents),
        "average_resolution_hours": avg_resolution,
        "by_category": [
            {"category": c, "label": CATEGORIES.get(c, {}).get("label", c), "count": category_counts.get(c, 0)} for c in CATEGORIES
        ],
        "by_status": [{"status": s, "label": STATUS_LABELS.get(s, s), "count": status_counts.get(s, 0)} for s in STATUSES],
        "by_zone": [{"zone": z, "count": c} for z, c in zone_counts.most_common()],
        "by_risk": [{"level": lvl, "count": risk_counts.get(lvl, 0)} for lvl in ("critical", "high", "medium", "low", "unassessed")],
        "by_verification": [{"status": s, "count": verification_counts.get(s, 0)} for s in ("verified", "partially_verified", "unverified", "needs_human_review")],
    }


@router.get("/analytics/trends")
def analytics_trends(days: int = Query(default=14, ge=1, le=90), db: Session = Depends(get_db)):
    incidents = _all_incidents(db)
    today = utcnow().date()
    buckets: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "critical": 0, "high": 0, "resolved": 0})
    dates = [(today - timedelta(days=offset)).isoformat() for offset in range(days - 1, -1, -1)]
    for d in dates:
        buckets[d]  # ensure key exists
    for incident in incidents:
        day = incident.created_at.date().isoformat()
        if day in buckets:
            buckets[day]["total"] += 1
            risk = latest_risk(incident)
            if risk and risk.level in ("critical", "high"):
                buckets[day][risk.level] += 1
        if incident.closed_at and incident.status == "resolved":
            closed_day = incident.closed_at.date().isoformat()
            if closed_day in buckets:
                buckets[closed_day]["resolved"] += 1
    return {"days": days, "series": [{"date": d, **buckets[d]} for d in dates]}
