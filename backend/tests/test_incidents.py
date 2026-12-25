"""Incident submission, lifecycle, privacy and validation tests."""

from __future__ import annotations

from conftest import TINY_PNG, valid_payload


def test_submit_valid_incident_creates_tracking_id_and_runs_workflow(submit_incident):
    response = submit_incident()
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["tracking_id"].startswith("KHI-")
    assert body["status"] == "under_review"
    assert body["workflow_id"]
    assert body["risk_assessment"]["level"] in ("low", "medium", "high", "critical")
    assert len(body["verifications"]) >= 1
    assert body["location"]["latitude"] == 24.8607  # staff view has exact location


def test_public_detail_hides_exact_location_and_reporter_contact(client, submit_incident):
    response = submit_incident(reporter_contact="private-reporter@example.test")
    body = response.json()
    public = client.get(f"/api/incidents/{body['tracking_id']}")
    assert public.status_code == 200
    data = public.json()
    assert "reporter_contact" not in data
    assert "assigned_to" not in data
    assert "latitude" not in data["location"]
    assert "longitude" not in data["location"]
    assert "public_latitude" in data["location"]
    # Public coordinates must be coarsened, not the exact submission point
    assert (data["location"]["public_latitude"], data["location"]["public_longitude"]) != (24.8607, 67.0011)


def test_submit_missing_description_returns_422(submit_incident):
    response = submit_incident(description="")
    assert response.status_code == 422


def test_submit_short_description_returns_422(submit_incident):
    response = submit_incident(description="too short")
    assert response.status_code == 422


def test_submit_whitespace_description_returns_422(submit_incident):
    response = submit_incident(description="              ")
    assert response.status_code == 422


def test_submit_invalid_category_returns_422(submit_incident):
    response = submit_incident(category="alien_invasion")
    assert response.status_code == 422


def test_submit_invalid_latitude_returns_422(submit_incident):
    response = submit_incident(latitude="999")
    assert response.status_code == 422


def test_submit_image_validation_rejects_non_image(submit_incident):
    response = submit_incident(image=("fake.png", b"this is definitely not an image", "image/png"))
    assert response.status_code == 400
    assert "Unsupported image type" in response.json()["detail"]


def test_submit_image_rejects_oversized_file(submit_incident, settings, monkeypatch):
    monkeypatch.setattr(settings, "max_upload_bytes", 50)
    response = submit_incident(image=("evidence.png", TINY_PNG, "image/png"))
    assert response.status_code == 400
    assert "limit" in response.json()["detail"].lower()


def test_submit_with_valid_image_and_authenticated_download(client, submit_incident, reviewer_headers):
    response = submit_incident(image=("evidence.png", TINY_PNG, "image/png"))
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["has_image"] is True
    assert len(body["images"]) == 1
    # Evidence is not public: anonymous download must be rejected
    assert client.get(f"/api/incidents/{body['id']}/image").status_code == 401
    authed = client.get(f"/api/incidents/{body['id']}/image", headers=reviewer_headers)
    assert authed.status_code == 200
    assert authed.content.startswith(b"\x89PNG")


def test_image_endpoint_404_when_no_image(client, submit_incident, reviewer_headers):
    body = submit_incident().json()
    assert client.get(f"/api/incidents/{body['id']}/image", headers=reviewer_headers).status_code == 404


def test_get_incident_by_tracking_id(client, submit_incident):
    body = submit_incident().json()
    response = client.get(f"/api/incidents/{body['tracking_id']}")
    assert response.status_code == 200
    assert response.json()["id"] == body["id"]


def test_get_unknown_incident_returns_404(client):
    assert client.get("/api/incidents/does-not-exist").status_code == 404


def test_list_incidents_filters_and_pagination(client, submit_incident):
    body = submit_incident(category="street_lighting", description="The street light near the bus stop is broken and the whole area is dark at night.").json()
    page = client.get("/api/incidents", params={"category": "street_lighting", "page_size": 2, "page": 1}).json()
    assert page["total"] >= 1
    assert all(item["category"] == "street_lighting" for item in page["items"])
    assert len(page["items"]) <= 2
    found = client.get("/api/incidents", params={"search": body["tracking_id"]}).json()
    assert found["total"] == 1
    assert found["items"][0]["id"] == body["id"]


def test_public_list_exposes_no_private_fields(client):
    items = client.get("/api/incidents", params={"page_size": 50}).json()["items"]
    assert items
    for item in items:
        assert "reporter_contact" not in item
        assert "assigned_to" not in item
        assert item["is_public"] is True


def test_staff_list_includes_admin_fields(client, admin_headers):
    items = client.get("/api/incidents", params={"page_size": 5}, headers=admin_headers).json()["items"]
    assert items
    assert "reporter_contact" in items[0]
    assert "assigned_to" in items[0]


def test_reviewer_can_approve_incident_with_audit(client, reviewer_headers, submit_incident):
    body = submit_incident().json()
    response = client.patch(f"/api/incidents/{body['id']}/status", json={"status": "approved"}, headers=reviewer_headers)
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "approved"
    logs = client.get("/api/admin/audit-logs", params={"target_id": body["id"]}, headers=reviewer_headers).json()
    actions = [a["action"] for a in logs]
    assert "incident.status_changed" in actions
    assert "incident.created" in actions


def test_invalid_status_transition_returns_409(client, admin_headers, submit_incident):
    body = submit_incident().json()
    # under_review -> submitted is not an allowed transition
    response = client.patch(f"/api/incidents/{body['id']}/status", json={"status": "submitted"}, headers=admin_headers)
    assert response.status_code == 409


def test_same_status_update_returns_400(client, admin_headers, submit_incident):
    body = submit_incident().json()
    response = client.patch(f"/api/incidents/{body['id']}/status", json={"status": body["status"]}, headers=admin_headers)
    assert response.status_code == 400


def test_reject_requires_reason(client, admin_headers, submit_incident):
    body = submit_incident().json()
    without_reason = client.patch(f"/api/incidents/{body['id']}/status", json={"status": "rejected"}, headers=admin_headers)
    assert without_reason.status_code == 422
    with_reason = client.patch(
        f"/api/incidents/{body['id']}/status", json={"status": "rejected", "reason": "Duplicate of an existing report"}, headers=admin_headers
    )
    assert with_reason.status_code == 200
    assert with_reason.json()["status"] == "rejected"
    logs = client.get("/api/admin/audit-logs", params={"target_id": body["id"]}, headers=admin_headers).json()
    rejected = [a for a in logs if a["action"] == "incident.status_changed" and a["details"].get("to") == "rejected"]
    assert rejected and rejected[0]["reason"] == "Duplicate of an existing report"


def test_citizen_cannot_change_status(client, citizen_headers, submit_incident):
    body = submit_incident().json()
    response = client.patch(f"/api/incidents/{body['id']}/status", json={"status": "approved"}, headers=citizen_headers)
    assert response.status_code == 403


def test_unauthenticated_cannot_change_status(client, submit_incident):
    body = submit_incident().json()
    response = client.patch(f"/api/incidents/{body['id']}/status", json={"status": "approved"})
    assert response.status_code == 401


def test_assign_incident_to_reviewer(client, admin_headers, submit_incident):
    body = submit_incident().json()
    users = client.get("/api/admin/users", headers=admin_headers).json()
    reviewer = next(u for u in users if u["email"] == "reviewer@safestreets.pk")
    response = client.post(f"/api/incidents/{body['id']}/assign", json={"assignee_id": reviewer["id"]}, headers=admin_headers)
    assert response.status_code == 200
    assert response.json()["assigned_to"] == reviewer["id"]
    assert response.json()["assigned_to_name"] == reviewer["name"]


def test_assign_to_citizen_rejected(client, admin_headers, submit_incident):
    body = submit_incident().json()
    users = client.get("/api/admin/users", headers=admin_headers).json()
    citizen = next(u for u in users if u["email"] == "citizen@safestreets.pk")
    response = client.post(f"/api/incidents/{body['id']}/assign", json={"assignee_id": citizen["id"]}, headers=admin_headers)
    assert response.status_code == 400


def test_citizen_cannot_assign(client, citizen_headers, submit_incident):
    body = submit_incident().json()
    response = client.post(f"/api/incidents/{body['id']}/assign", json={"assignee_id": "whoever"}, headers=citizen_headers)
    assert response.status_code == 403


def test_verify_incident_records_decision(client, reviewer_headers, submit_incident):
    body = submit_incident().json()
    response = client.post(
        f"/api/incidents/{body['id']}/verify",
        json={"status": "verified", "rationale": "Confirmed with field photos and site visit."},
        headers=reviewer_headers,
    )
    assert response.status_code == 200
    verifications = response.json()["verifications"]
    assert verifications[-1]["status"] == "verified"
    assert verifications[-1]["actor"] == "user:reviewer@safestreets.pk"


def test_verify_rejects_unknown_status(client, reviewer_headers, submit_incident):
    body = submit_incident().json()
    response = client.post(
        f"/api/incidents/{body['id']}/verify",
        json={"status": "totally_verified", "rationale": "Not a real status value."},
        headers=reviewer_headers,
    )
    assert response.status_code == 422


def test_history_timeline_includes_agent_events(client, submit_incident):
    body = submit_incident().json()
    response = client.get(f"/api/incidents/{body['id']}/history")
    assert response.status_code == 200
    events = response.json()["events"]
    titles = [e["title"] for e in events]
    assert any("Report submitted" in t for t in titles)
    assert any("Risk Assessment" in t or "risk" in t.lower() for t in titles)
    assert any("Geospatial Intelligence" in t for t in titles)


def test_submission_rate_limit(client, monkeypatch, settings, submit_incident):
    monkeypatch.setattr(settings, "rate_limit_per_minute", 2)
    assert submit_incident().status_code == 201
    assert submit_incident().status_code == 201
    blocked = submit_incident()
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers
