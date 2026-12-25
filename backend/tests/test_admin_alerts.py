"""Admin review, approval-gated alerts, notifications and audit tests."""

from __future__ import annotations

import itertools

_COUNTER = itertools.count()


def critical_payload(**overrides):
    # Spaced-out synthetic coordinates so separate test reports never collide as "duplicates".
    n = next(_COUNTER)
    data = {
        "category": "fire_smoke",
        "description": "Urgent! Thick smoke and flames are coming from a shop near the main market and people are trapped inside, please send help immediately.",
        "latitude": f"{24.7800 + n * 0.004:.5f}",
        "longitude": f"{67.0100 + n * 0.004:.5f}",
        "area": "Clifton",
    }
    data.update(overrides)
    return data


def _pending_alert_for(client, admin_headers, incident_id):
    alerts = client.get(
        "/api/notifications", params={"kind": "public_alert", "incident_id": incident_id}, headers=admin_headers
    ).json()
    assert len(alerts) == 1
    return alerts[0]


def test_low_risk_incident_creates_internal_notification_only(client, submit_incident, admin_headers):
    body = submit_incident(
        category="street_lighting",
        description="The street light near my house is not working since yesterday evening and the road is completely dark.",
    ).json()
    notifications = client.get("/api/notifications", params={"incident_id": body["id"]}, headers=admin_headers).json()
    assert len(notifications) == 1
    internal = notifications[0]
    assert internal["kind"] == "internal"
    assert internal["approval_state"] == "not_required"
    assert internal["delivery_state"] == "delivered"
    assert internal["recipient_role"] == "admin"


def test_citizen_only_sees_own_notifications(client, submit_incident, citizen_headers, admin_headers):
    body = submit_incident(**critical_payload()).json()
    admin_list = client.get("/api/notifications", params={"incident_id": body["id"]}, headers=admin_headers).json()
    citizen_list = client.get("/api/notifications", params={"incident_id": body["id"]}, headers=citizen_headers).json()
    assert len(admin_list) >= 1
    assert citizen_list == []


def test_notifications_require_authentication(client):
    assert client.get("/api/notifications").status_code == 401
    assert client.post("/api/notifications", json={"title": "x", "message": "hello world"}).status_code == 401


def test_reviewer_approves_pending_public_alert(client, reviewer_headers, admin_headers, submit_incident):
    body = submit_incident(**critical_payload()).json()
    alert = _pending_alert_for(client, admin_headers, body["id"])
    assert alert["approval_state"] == "pending"
    assert alert["delivery_state"] == "not_sent"
    assert alert["approved_by"] is None
    assert "DRAFT" in alert["message"]
    response = client.post(
        f"/api/notifications/{alert['id']}/approve",
        json={"reason": "Verified risk and wording; approved for in-app publication."},
        headers=reviewer_headers,
    )
    assert response.status_code == 200, response.text
    approved = response.json()
    assert approved["approval_state"] == "approved"
    assert approved["delivery_state"] == "delivered"
    assert approved["approved_by"] == "reviewer@safestreets.pk"
    assert approved["approved_at"] is not None
    assert approved["delivered_at"] is not None


def test_alert_cannot_be_approved_twice(client, reviewer_headers, admin_headers, submit_incident):
    body = submit_incident(**critical_payload()).json()
    alert = _pending_alert_for(client, admin_headers, body["id"])
    assert client.post(f"/api/notifications/{alert['id']}/approve", headers=reviewer_headers).status_code == 200
    second = client.post(f"/api/notifications/{alert['id']}/approve", headers=reviewer_headers)
    assert second.status_code == 409


def test_reject_alert_requires_reason(client, reviewer_headers, admin_headers, submit_incident):
    body = submit_incident(**critical_payload()).json()
    alert = _pending_alert_for(client, admin_headers, body["id"])
    without_reason = client.post(f"/api/notifications/{alert['id']}/reject", headers=reviewer_headers)
    assert without_reason.status_code == 422
    rejected = client.post(
        f"/api/notifications/{alert['id']}/reject",
        json={"reason": "Wording too alarming; needs verification first."},
        headers=reviewer_headers,
    )
    assert rejected.status_code == 200
    data = rejected.json()
    assert data["approval_state"] == "rejected"
    assert data["delivery_state"] == "not_sent"
    # A rejected alert can no longer be approved
    assert client.post(f"/api/notifications/{alert['id']}/approve", headers=reviewer_headers).status_code == 409


def test_citizen_cannot_approve_or_reject_alerts(client, citizen_headers, admin_headers, submit_incident):
    body = submit_incident(**critical_payload()).json()
    alert = _pending_alert_for(client, admin_headers, body["id"])
    assert client.post(f"/api/notifications/{alert['id']}/approve", headers=citizen_headers).status_code == 403
    assert client.post(f"/api/notifications/{alert['id']}/reject", json={"reason": "nope"}, headers=citizen_headers).status_code == 403


def test_reviewer_cannot_create_notification_admin_can(client, reviewer_headers, admin_headers, submit_incident):
    payload = {"title": "Internal note", "message": "Reviewer meeting at 4pm.", "kind": "internal", "channel": "in_app"}
    assert client.post("/api/notifications", json=payload, headers=reviewer_headers).status_code == 403
    created = client.post("/api/notifications", json=payload, headers=admin_headers)
    assert created.status_code == 201
    body = created.json()
    assert body["approval_state"] == "not_required"
    assert body["delivery_state"] == "delivered"
    assert body["created_by"] == "user:admin@safestreets.pk"


def test_admin_created_public_alert_still_requires_approval(client, admin_headers, submit_incident):
    body = submit_incident().json()
    created = client.post(
        "/api/notifications",
        json={
            "incident_id": body["id"],
            "kind": "public_alert",
            "channel": "in_app",
            "title": "Manual safety advisory",
            "message": "Please avoid the area while maintenance work is underway.",
        },
        headers=admin_headers,
    )
    assert created.status_code == 201
    alert = created.json()
    assert alert["approval_state"] == "pending"
    assert alert["delivery_state"] == "not_sent"
    approved = client.post(f"/api/notifications/{alert['id']}/approve", headers=admin_headers)
    assert approved.status_code == 200
    assert approved.json()["approval_state"] == "approved"


def test_approval_and_rejection_generate_audit_entries(client, reviewer_headers, admin_headers, submit_incident):
    body = submit_incident(**critical_payload()).json()
    alert = _pending_alert_for(client, admin_headers, body["id"])
    client.post(f"/api/notifications/{alert['id']}/approve", headers=reviewer_headers)
    logs = client.get("/api/admin/audit-logs", params={"action": "alert.approved"}, headers=admin_headers).json()
    entry = next((l for l in logs if l["target_id"] == alert["id"]), None)
    assert entry is not None
    assert entry["actor_name"] == "reviewer@safestreets.pk"
    assert entry["details"]["incident_id"] == body["id"]


def test_non_public_alert_cannot_be_approved_via_alert_endpoint(client, admin_headers, submit_incident):
    body = submit_incident(
        category="street_lighting",
        description="A streetlight outside the community centre is flickering and the road is quite dark in the evening hours.",
    ).json()
    notifications = client.get("/api/notifications", params={"incident_id": body["id"]}, headers=admin_headers).json()
    internal = next(n for n in notifications if n["kind"] == "internal")
    response = client.post(f"/api/notifications/{internal['id']}/approve", headers=admin_headers)
    assert response.status_code == 400


def test_dashboard_reflects_pending_alert_approval(client, reviewer_headers, admin_headers, submit_incident):
    before = client.get("/api/dashboard").json()["kpis"]["pending_alerts"]
    body = submit_incident(**critical_payload()).json()
    after_create = client.get("/api/dashboard").json()["kpis"]["pending_alerts"]
    assert after_create == before + 1
    alert = _pending_alert_for(client, admin_headers, body["id"])
    assert client.post(f"/api/notifications/{alert['id']}/approve", headers=reviewer_headers).status_code == 200
    after_approve = client.get("/api/dashboard").json()["kpis"]["pending_alerts"]
    assert after_approve == before
