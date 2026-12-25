from __future__ import annotations

from sqlalchemy import select

from app.agents.context import AgentContext
from app.core.constants import KARACHI_ZONES
from app.database.session import SessionLocal
from app.models.entities import GeographicZone, Incident, IncidentLocation
from app.schemas.schemas import AgentResult
from app.services.geo import (
    bounding_box,
    coarsen_point,
    haversine_km,
    resolve_zone,
    valid_coordinates,
    within_karachi,
)

NEARBY_RADIUS_KM = 1.0
CLUSTER_RADIUS_KM = 0.5


def find_nearby_incidents(db, *, latitude: float, longitude: float, radius_km: float, exclude_id: str | None = None,
                          limit: int = 25) -> list[dict]:
    """Spatial lookup: indexed bounding-box prefilter in SQL, exact haversine in Python."""
    min_lat, max_lat, min_lng, max_lng = bounding_box(latitude, longitude, radius_km)
    stmt = (
        select(Incident, IncidentLocation)
        .join(IncidentLocation, IncidentLocation.incident_id == Incident.id)
        .where(
            IncidentLocation.latitude >= min_lat,
            IncidentLocation.latitude <= max_lat,
            IncidentLocation.longitude >= min_lng,
            IncidentLocation.longitude <= max_lng,
        )
    )
    if exclude_id:
        stmt = stmt.where(Incident.id != exclude_id)
    rows = db.execute(stmt).all()
    results: list[dict] = []
    for incident, loc in rows:
        distance = haversine_km(latitude, longitude, loc.latitude, loc.longitude)
        if distance <= radius_km:
            results.append(
                {
                    "id": incident.id,
                    "tracking_id": incident.tracking_id,
                    "category": incident.category,
                    "status": incident.status,
                    "description": incident.description,
                    "distance_km": round(distance, 3),
                    "created_at": incident.created_at.isoformat() if incident.created_at else None,
                    "is_synthetic": incident.is_synthetic,
                }
            )
    results.sort(key=lambda r: r["distance_km"])
    return results[:limit]


async def run(ctx: AgentContext) -> AgentResult:
    valid = valid_coordinates(ctx.latitude, ctx.longitude)
    inside = valid and within_karachi(ctx.latitude, ctx.longitude)
    public_lat, public_lng = coarsen_point(ctx.latitude, ctx.longitude, ctx.category) if valid else (ctx.latitude, ctx.longitude)

    zone = resolve_zone(ctx.latitude, ctx.longitude) if valid else None
    nearby: list[dict] = []
    same_category: list[dict] = []
    if valid and inside:
        with SessionLocal() as db:
            nearby = find_nearby_incidents(
                db,
                latitude=ctx.latitude,
                longitude=ctx.longitude,
                radius_km=NEARBY_RADIUS_KM,
                exclude_id=ctx.incident_id,
            )
            zone_row = db.scalar(select(GeographicZone).where(GeographicZone.name == zone["name"])) if zone else None
            zone_id = zone_row.id if zone_row else None
    else:
        zone_id = None

    same_category = [n for n in nearby if n["category"] == ctx.category]
    close_same = [n for n in same_category if n["distance_km"] <= CLUSTER_RADIUS_KM]
    cluster_suspected = len(close_same) >= 2

    if not valid:
        summary = "Coordinates are invalid; geospatial context unavailable."
    elif not inside:
        summary = "Coordinates are outside the Karachi service area; report needs manual location review."
    else:
        zone_name = zone["name"] if zone else "unmapped area"
        summary = (
            f"Location validated inside Karachi ({zone_name}). {len(nearby)} nearby report(s) within 1 km, "
            f"{len(same_category)} of the same category."
        )
        if cluster_suspected:
            summary += " Possible incident cluster detected."

    return AgentResult(
        agent_id="geospatial",
        status="completed",
        summary=summary,
        data={
            "valid_coordinates": valid,
            "within_city": inside,
            "zone_name": zone["name"] if zone else None,
            "zone_id": zone_id,
            "zone_distance_km": zone["distance_km"] if zone else None,
            "area": ctx.area,
            "public_location": {"public_latitude": public_lat, "public_longitude": public_lng},
            "nearby": nearby,
            "nearby_count": len(nearby),
            "nearby_same_category": len(same_category),
            "nearby_same_category_ids": [n["tracking_id"] for n in same_category],
            "cluster_suspected": cluster_suspected,
        },
        confidence=0.9 if inside else 0.4,
    )
