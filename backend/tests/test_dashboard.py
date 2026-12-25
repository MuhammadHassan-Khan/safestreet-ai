"""Dashboard, map, analytics, geospatial helper and agent-inspection API tests."""

from __future__ import annotations

from app.core.constants import AGENT_DEFINITIONS
from app.services.geo import (
    bounding_box,
    coarsen_point,
    haversine_km,
    resolve_zone,
    valid_coordinates,
    within_karachi,
)


def test_health_endpoint(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["demo_mode"] is True
    assert body["database"] == "sqlite"


def test_dashboard_kpis_are_consistent(client):
    dashboard = client.get("/api/dashboard").json()
    incidents = client.get("/api/incidents", params={"page_size": 100}).json()
    kpis = dashboard["kpis"]
    assert kpis["total_reports"] == incidents["total"]
    assert kpis["resolved_reports"] == len([i for i in incidents["items"] if i["status"] == "resolved"])
    assert 0 <= kpis["community_safety_index"] <= 100
    assert dashboard["demo_mode"] is True
    assert "synthetic" in dashboard["data_label"].lower()
    assert len(dashboard["recent_incidents"]) <= 6
    assert len(dashboard["trend"]) == 7
    assert sum(c["count"] for c in dashboard["status_breakdown"]) == kpis["total_reports"]


def test_dashboard_safety_index_is_transparent(client):
    safety = client.get("/api/dashboard").json()["safety_index"]
    assert safety["validated_model"] is False
    assert "formula" in safety
    assert safety["band"] in ("stable", "safe", "watch", "elevated", "critical")
    assert safety["active_incidents"] >= 0


def test_map_markers_use_only_coarsened_public_coordinates(client, admin_headers):
    markers = client.get("/api/map/incidents").json()
    assert markers["location_precision"] == "coarsened_public_grid"
    assert markers["count"] == len(markers["markers"]) and markers["count"] > 0
    by_id = {m["id"]: m for m in markers["markers"]}
    # Compare a sample against private staff detail: marker coords must equal the public (coarsened) ones.
    for marker in list(by_id.values())[:5]:
        assert "reporter_contact" not in marker
        assert "storage_key" not in marker
        detail = client.get(f"/api/incidents/{marker['id']}", headers=admin_headers).json()
        assert marker["latitude"] == detail["location"]["public_latitude"]
        assert marker["longitude"] == detail["location"]["public_longitude"]
        # Seeded exact coordinates must never be exposed through the map feed.
        assert (marker["latitude"], marker["longitude"]) != (detail["location"]["latitude"], detail["location"]["longitude"])


def test_map_category_filter(client):
    all_markers = client.get("/api/map/incidents").json()["markers"]
    fire = client.get("/api/map/incidents", params={"category": "fire_smoke"}).json()["markers"]
    assert len(fire) >= 1
    assert all(m["category"] == "fire_smoke" for m in fire)
    assert len(fire) < len(all_markers)


def test_map_excludes_outside_city_reports(client, submit_incident):
    body = submit_incident(latitude="31.5204", longitude="74.3587", area="Lahore").json()
    markers = client.get("/api/map/incidents", params={"include_synthetic": "false"}).json()["markers"]
    assert all(m["id"] != body["id"] for m in markers)
    # Verification agent must flag the out-of-city location
    assert "outside the karachi service area" in body["verifications"][0]["rationale"].lower()


def test_analytics_overview_and_trends(client):
    overview = client.get("/api/analytics/overview").json()
    dashboard = client.get("/api/dashboard").json()
    assert overview["total_reports"] == dashboard["kpis"]["total_reports"]
    assert sum(x["count"] for x in overview["by_category"]) == overview["total_reports"]
    assert sum(x["count"] for x in overview["by_status"]) == overview["total_reports"]
    assert sum(x["count"] for x in overview["by_zone"]) == overview["total_reports"]
    trends = client.get("/api/analytics/trends", params={"days": 7}).json()
    assert len(trends["series"]) == 7
    assert all({"date", "total", "critical", "high", "resolved"} <= set(point) for point in trends["series"])


def test_agents_roster_lists_all_nine_agents(client):
    response = client.get("/api/agents")
    assert response.status_code == 200
    body = response.json()
    ids = [a["id"] for a in body["agents"]]
    assert set(ids) == set(AGENT_DEFINITIONS.keys())
    assert len(ids) == 9
    for agent in body["agents"]:
        assert agent["state"] in ("idle", "running", "completed", "failed", "waiting_approval")
        assert agent["name"] and agent["role"]


def test_agent_activity_and_workflow_detail(client, submit_incident):
    body = submit_incident().json()
    wf = body["workflow_id"]
    activity = client.get("/api/agents/activity", params={"workflow_id": wf, "limit": 100}).json()
    assert len(activity) >= 8
    assert all(a["workflow_id"] == wf for a in activity)
    detail = client.get(f"/api/agents/workflows/{wf}").json()
    assert detail["id"] == wf
    assert detail["correlation_id"] == wf
    assert len(detail["executions"]) >= 8
    assert any(e["agent_id"] == "classification" and e["status"] == "completed" for e in detail["executions"])
    assert client.get("/api/agents/workflows/not-a-workflow").status_code == 404


def test_coarsen_point_is_coarser_for_sensitive_categories():
    lat, lng = 24.86073, 67.00113
    general = coarsen_point(lat, lng, "road_hazard")
    sensitive = coarsen_point(lat, lng, "public_safety")
    assert general != (lat, lng)
    assert sensitive != (lat, lng)
    # sensitive grid step (0.01) is larger than general step (0.005)
    assert sensitive[0] != general[0] or sensitive[1] != general[1]


def test_coarsen_point_is_deterministic_grid():
    a = coarsen_point(24.8607, 67.0011, "road_hazard")
    b = coarsen_point(24.8621, 67.0034, "road_hazard")
    assert a == b  # same ~550m grid cell snaps to the same public point


def test_haversine_and_zone_helpers():
    assert haversine_km(24.8607, 67.0011, 24.8607, 67.0011) == 0
    d1 = haversine_km(24.8607, 67.0011, 24.8138, 67.0300)
    d2 = haversine_km(24.8138, 67.0300, 24.8607, 67.0011)
    assert 5 < d1 < 7 and abs(d1 - d2) < 1e-9
    zone = resolve_zone(24.8607, 67.0011)
    assert zone is not None and zone["name"] == "Saddar"
    assert resolve_zone(31.5204, 74.3587) is None


def test_bounding_box_and_coordinate_validators():
    min_lat, max_lat, min_lng, max_lng = bounding_box(24.86, 67.00, 1.0)
    assert min_lat < 24.86 < max_lat and min_lng < 67.00 < max_lng
    assert within_karachi(24.8607, 67.0011) is True
    assert within_karachi(31.5204, 74.3587) is False
    assert valid_coordinates(24.8607, 67.0011) is True
    assert valid_coordinates(0, 0) is False
    assert valid_coordinates(91, 67) is False
