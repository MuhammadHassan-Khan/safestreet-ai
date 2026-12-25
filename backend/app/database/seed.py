"""Demo Mode seeding: synthetic Karachi incidents, users, zones and workflows.

All seeded incidents are explicitly synthetic (is_synthetic=True, source='demo') and must be
labelled as demo data wherever they appear.
"""

from __future__ import annotations

import struct
import zlib
from datetime import timedelta

from sqlalchemy import func, select

from app.core.constants import KARACHI_ZONES, ROLE_PERMISSIONS, ROLES, utcnow
from app.core.logging import get_logger
from app.core.security import hash_password
from app.database.session import SessionLocal
from app.models.entities import (
    AuditLog,
    GeographicZone,
    Incident,
    IncidentImage,
    IncidentLocation,
    Role,
    User,
    VerificationRecord,
)
from app.services.audit import record_audit
from app.services.geo import coarsen_point
from app.services.storage import save_image

logger = get_logger(__name__)

DEMO_USERS = [
    {"name": "Ayesha Khan", "email": "admin@safestreets.pk", "password": "Admin@123", "role": "admin"},
    {"name": "Bilal Ahmed", "email": "reviewer@safestreets.pk", "password": "Reviewer@123", "role": "reviewer"},
    {"name": "Sana Malik", "email": "citizen@safestreets.pk", "password": "Citizen@123", "role": "citizen"},
]


def _demo_png(width: int = 320, height: int = 200) -> bytes:
    """Generate a small valid PNG without external dependencies (synthetic evidence placeholder)."""

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    rows = []
    for y in range(height):
        row = bytearray([0])
        for x in range(width):
            r = 20 + (x * 60) // width
            g = 40 + (y * 80) // height
            b = 90 + ((x + y) * 60) // (width + height)
            row.extend((r, g, b))
        rows.append(bytes(row))
    raw = b"".join(rows)
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


# Synthetic demo incidents. Coordinates are approximate Karachi neighbourhood locations.
SYNTHETIC_INCIDENTS: list[dict] = [
    {
        "category": "infrastructure",
        "description": "An exposed live wire is hanging low over the footpath near the school gate on University Road. Children walk under it every morning and it is very dangerous.",
        "lat": 24.9412, "lng": 67.1187, "area": "University Road", "hours_ago": 1.5, "final_status": "under_review", "image": True,
    },
    {
        "category": "fire_smoke",
        "description": "Thick black smoke and flames are coming from a closed shop near the main market. People are gathering around and the fire appears to be spreading quickly.",
        "lat": 24.8621, "lng": 67.0034, "area": "Saddar", "hours_ago": 2.2, "final_status": "under_review", "image": True,
    },
    {
        "category": "public_safety",
        "description": "Two men are fighting with a knife near the bus stop and someone is bleeding. People are scared and need urgent help at the main road crossing.",
        "lat": 24.9215, "lng": 67.0840, "area": "Gulshan-e-Iqbal", "hours_ago": 3.0, "final_status": "under_review",
    },
    {
        "category": "medical_emergency",
        "description": "An elderly man has collapsed and is unconscious and bleeding near the hospital gate. Bystanders are trying to help but an ambulance is needed immediately.",
        "lat": 24.8112, "lng": 67.0322, "area": "Clifton", "hours_ago": 5.0, "final_status": "in_progress",
    },
    {
        "category": "road_hazard",
        "description": "A very large pothole has opened on the main road near the intersection and several bikes have already slipped. It is especially dangerous at night for cars and rickshaws.",
        "lat": 24.9361, "lng": 67.0364, "area": "North Nazimabad", "hours_ago": 8.0, "final_status": "in_progress", "image": True,
    },
    {
        "category": "flooding",
        "description": "The road near the bus stop is flooded with standing water after heavy rain and cars are stalled. Drainage is blocked and water is entering nearby shops.",
        "lat": 24.8318, "lng": 67.1412, "area": "Korangi", "hours_ago": 11.0, "final_status": "approved",
    },
    {
        "category": "street_lighting",
        "description": "All the street lights on our street are not working since last week. The dark street makes it unsafe for women and students walking home in the evening.",
        "lat": 24.8145, "lng": 67.0620, "area": "DHA", "hours_ago": 26.0, "final_status": "resolved",
    },
    {
        "category": "traffic_violation",
        "description": "Bikes are racing and going the wrong way on the main road near the school every evening. Reckless driving is putting students and pedestrians at serious risk.",
        "lat": 24.9218, "lng": 67.1285, "area": "Gulistan-e-Johar", "hours_ago": 30.0, "final_status": "under_review",
    },
    {
        "category": "road_hazard",
        "description": "An open manhole without any cover is lying in the middle of the road near the market. Children and bikes could easily fall inside, especially after dark.",
        "lat": 24.8724, "lng": 66.9912, "area": "Lyari", "hours_ago": 36.0, "final_status": "in_progress",
    },
    {
        "category": "public_safety",
        "description": "A suspicious man on a bike has been following women at night near the park for several days. Residents feel unsafe walking alone after dark in the area.",
        "lat": 24.9128, "lng": 67.0312, "area": "Nazimabad", "hours_ago": 44.0, "final_status": "under_review",
    },
    {
        "category": "street_lighting",
        "description": "The lamp post light near the bus stop is broken and sparks are coming from it. The area is completely dark at night and people cannot see the road clearly.",
        "lat": 24.8512, "lng": 67.1788, "area": "Landhi", "hours_ago": 52.0, "final_status": "closed",
    },
    {
        "category": "infrastructure",
        "description": "A large tree fell on the road during the storm and is blocking both lanes near the main chowrangi. Traffic is jammed and the broken branches are a hazard for bikes.",
        "lat": 24.8925, "lng": 67.1985, "area": "Malir", "hours_ago": 70.0, "final_status": "resolved",
    },
    {
        "category": "fire_smoke",
        "description": "There is a strong smell of gas leak from the main pipeline near the residential flats. Residents are worried about a fire or explosion and want urgent inspection.",
        "lat": 24.9508, "lng": 66.9822, "area": "Orangi", "hours_ago": 82.0, "final_status": "rejected",
    },
    {
        "category": "medical_emergency",
        "description": "A road accident happened at the intersection and a young man is injured and bleeding. He cannot walk and an ambulance has not arrived yet, please send help soon.",
        "lat": 24.8412, "lng": 66.9895, "area": "Keamari", "hours_ago": 100.0, "final_status": "resolved",
    },
    {
        "category": "road_hazard",
        "description": "Gravel and broken bricks from a construction site are scattered on the main road after the storm. Cars are swerving suddenly to avoid the debris and it is causing traffic.",
        "lat": 24.9112, "lng": 66.9712, "area": "Baldia", "hours_ago": 120.0, "final_status": "resolved",
    },
    {
        "category": "other",
        "description": "There is a problem here please fix it soon.",
        "lat": 24.8622, "lng": 67.0020, "area": "Saddar", "hours_ago": 140.0, "final_status": "needs_info",
    },
]


def ensure_reference_data() -> None:
    with SessionLocal() as db:
        for role_name in ROLES:
            role = db.scalar(select(Role).where(Role.name == role_name))
            if role is None:
                db.add(Role(name=role_name, description=f"{role_name.title()} role", permissions=ROLE_PERMISSIONS[role_name]))
        zone_names = {z["name"] for z in KARACHI_ZONES}
        existing_zones = {z.name for z in db.scalars(select(GeographicZone)).all()}
        for zone in KARACHI_ZONES:
            if zone["name"] not in existing_zones:
                db.add(
                    GeographicZone(
                        name=zone["name"],
                        center_lat=zone["lat"],
                        center_lng=zone["lng"],
                        radius_km=zone["radius_km"],
                        details={"source": "approximate demo zone"},
                    )
                )
        db.commit()


def ensure_users() -> None:
    with SessionLocal() as db:
        roles = {r.name: r for r in db.scalars(select(Role)).all()}
        for spec in DEMO_USERS:
            if db.scalar(select(User).where(User.email == spec["email"])) is None:
                db.add(
                    User(
                        name=spec["name"],
                        email=spec["email"],
                        password_hash=hash_password(spec["password"]),
                        role_id=roles[spec["role"]].id,
                    )
                )
        db.commit()


async def seed_demo_incidents() -> int:
    """Create synthetic incidents and run the REAL agent workflow for each."""
    from app.agents.orchestrator import run_workflow

    created = 0
    now = utcnow()
    for spec in SYNTHETIC_INCIDENTS:
        with SessionLocal() as db:
            existing = db.scalar(
                select(func.count(Incident.id)).where(Incident.is_synthetic.is_(True), Incident.description == spec["description"])
            )
            if existing:
                continue
            created_at = now - timedelta(hours=spec["hours_ago"])
            incident = Incident(
                tracking_id="PENDING",
                category=spec["category"],
                description=spec["description"],
                status="submitted",
                source="demo",
                is_synthetic=True,
                created_at=created_at,
                updated_at=created_at,
            )
            db.add(incident)
            db.flush()
            incident.tracking_id = f"KHI-{created_at.year}-{incident.id[:6].upper()}"
            public_lat, public_lng = coarsen_point(spec["lat"], spec["lng"], spec["category"])
            db.add(
                IncidentLocation(
                    incident_id=incident.id,
                    latitude=spec["lat"],
                    longitude=spec["lng"],
                    public_latitude=public_lat,
                    public_longitude=public_lng,
                    area=spec["area"],
                )
            )
            if spec.get("image"):
                data = _demo_png()
                stored = save_image(data, "image/png", original_name="synthetic-evidence.png")
                db.add(
                    IncidentImage(
                        incident_id=incident.id,
                        storage_key=stored.storage_key,
                        original_name="synthetic-evidence.png",
                        mime_type=stored.mime_type,
                        size_bytes=stored.size_bytes,
                        created_at=created_at,
                    )
                )
            db.commit()
            incident_id = incident.id
            tracking_id = incident.tracking_id

        summary = await run_workflow(incident_id)

        # Move seeded incident to its target lifecycle state (with audit trail)
        with SessionLocal() as db:
            incident = db.get(Incident, incident_id)
            final_status = spec["final_status"]
            incident.status = final_status
            incident.updated_at = now - timedelta(hours=max(spec["hours_ago"] - 1, 0))
            if final_status in ("resolved", "closed"):
                incident.closed_at = incident.updated_at
            db.add(
                AuditLog(
                    actor_name="system:demo-seed",
                    action="incident.seeded",
                    target_type="incident",
                    target_id=incident.id,
                    reason="Synthetic demo data seeded and processed by the live agent workflow",
                    details={
                        "tracking_id": tracking_id,
                        "is_synthetic": True,
                        "workflow_risk_level": summary.get("risk_level"),
                        "agent_safety_decision": summary.get("safety_decision"),
                    },
                )
            )
            if final_status in ("approved", "in_progress", "resolved"):
                reviewer = db.scalar(select(User).where(User.email == "reviewer@safestreets.pk"))
                if reviewer is not None:
                    db.add(
                        VerificationRecord(
                            incident_id=incident_id,
                            status="verified",
                            rationale="Reviewed and verified by demo reviewer against report details.",
                            actor=f"user:{reviewer.email}",
                        )
                    )
            db.commit()
        created += 1
    return created


async def seed_demo_data() -> None:
    if not __import__("app.core.config", fromlist=["get_settings"]).get_settings().demo_mode:
        return
    ensure_reference_data()
    ensure_users()
    with SessionLocal() as db:
        count = db.scalar(select(func.count(Incident.id)))
    if count and count > 0:
        return
    logger.info("Seeding synthetic demo incidents and running workflows...")
    created = await seed_demo_incidents()
    logger.info("Demo seed complete: %s synthetic incidents", created)
