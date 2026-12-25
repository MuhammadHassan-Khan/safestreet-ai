"""Geospatial helpers shared by the API and the Geospatial Intelligence agent.

All distance math is done in Python so the app behaves identically on SQLite and PostgreSQL.
"""

from __future__ import annotations

import math

from app.core.constants import (
    KARACHI_BOUNDS,
    KARACHI_ZONES,
    PUBLIC_LOCATION_STEP,
    SENSITIVE_CATEGORIES,
    SENSITIVE_LOCATION_STEP,
)

EARTH_RADIUS_KM = 6371.0088


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def within_karachi(lat: float, lng: float) -> bool:
    b = KARACHI_BOUNDS
    return b["min_lat"] <= lat <= b["max_lat"] and b["min_lng"] <= lng <= b["max_lng"]


def valid_coordinates(lat: float, lng: float) -> bool:
    return -90 <= lat <= 90 and -180 <= lng <= 180 and not (lat == 0 and lng == 0)


def coarsen_point(lat: float, lng: float, category: str | None = None) -> tuple[float, float]:
    """Snap a private coordinate to a public grid cell center (~550m, ~1.1km for sensitive categories)."""
    step = SENSITIVE_LOCATION_STEP if category in SENSITIVE_CATEGORIES else PUBLIC_LOCATION_STEP
    snapped_lat = math.floor(lat / step) * step + step / 2
    snapped_lng = math.floor(lng / step) * step + step / 2
    return round(snapped_lat, 5), round(snapped_lng, 5)


def resolve_zone(lat: float, lng: float) -> dict | None:
    """Return the closest Karachi zone whose approximate radius contains the point."""
    best = None
    best_distance = float("inf")
    for zone in KARACHI_ZONES:
        distance = haversine_km(lat, lng, zone["lat"], zone["lng"])
        if distance <= zone["radius_km"] and distance < best_distance:
            best = zone
            best_distance = distance
    if best is not None:
        return {**best, "distance_km": round(best_distance, 2)}
    # Fallback: nearest zone if reasonably close (covers gaps between circles)
    for zone in KARACHI_ZONES:
        distance = haversine_km(lat, lng, zone["lat"], zone["lng"])
        if distance < best_distance:
            best = zone
            best_distance = distance
    if best is not None and best_distance <= 12:
        return {**best, "distance_km": round(best_distance, 2)}
    return None


def bounding_box(lat: float, lng: float, radius_km: float) -> tuple[float, float, float, float]:
    """Return (min_lat, max_lat, min_lng, max_lng) for a radius around a point."""
    dlat = radius_km / 111.0
    dlon = radius_km / (111.0 * max(math.cos(math.radians(lat)), 0.01))
    return lat - dlat, lat + dlat, lng - dlon, lng + dlon
