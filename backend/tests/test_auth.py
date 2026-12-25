"""Authentication and authorization tests (synthetic fixtures only)."""

from __future__ import annotations

import uuid

import pytest


def _register(client, **overrides):
    payload = {
        "name": "Test Citizen",
        "email": f"user-{uuid.uuid4().hex[:10]}@example.test",
        "password": "StrongPass1!",
    }
    payload.update(overrides)
    return client.post("/api/auth/register", json=payload)


def test_register_creates_citizen_account(client):
    response = _register(client)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert body["user"]["role"]["name"] == "citizen"
    assert "password_hash" not in body["user"]


def test_register_duplicate_email_conflict(client):
    email = f"dupe-{uuid.uuid4().hex[:8]}@example.test"
    assert _register(client, email=email).status_code == 201
    second = _register(client, email=email)
    assert second.status_code == 409


def test_register_rejects_short_password(client):
    response = _register(client, password="short")
    assert response.status_code == 422


def test_register_rejects_invalid_email(client):
    response = _register(client, email="not-an-email")
    assert response.status_code == 422


def test_login_admin_success(client):
    response = client.post("/api/auth/login", json={"email": "admin@safestreets.pk", "password": "Admin@123"})
    assert response.status_code == 200
    body = response.json()
    assert body["user"]["role"]["name"] == "admin"
    assert body["user"]["email"] == "admin@safestreets.pk"


def test_login_wrong_password(client):
    response = client.post("/api/auth/login", json={"email": "admin@safestreets.pk", "password": "WrongPassword!"})
    assert response.status_code == 401


def test_login_unknown_email(client):
    response = client.post("/api/auth/login", json={"email": "nobody@safestreets.pk", "password": "Whatever1!"})
    assert response.status_code == 401


def test_me_requires_token(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-real-token"}).status_code == 401


def test_me_returns_profile(client, admin_headers):
    response = client.get("/api/auth/me", headers=admin_headers)
    assert response.status_code == 200
    assert response.json()["email"] == "admin@safestreets.pk"


def test_citizen_cannot_read_audit_logs(client, citizen_headers):
    response = client.get("/api/admin/audit-logs", headers=citizen_headers)
    assert response.status_code == 403


def test_reviewer_and_admin_can_read_audit_logs(client, reviewer_headers, admin_headers):
    assert client.get("/api/admin/audit-logs", headers=reviewer_headers).status_code == 200
    assert client.get("/api/admin/audit-logs", headers=admin_headers).status_code == 200


def test_demo_accounts_exposed_in_demo_mode(client):
    response = client.get("/api/auth/demo-accounts")
    assert response.status_code == 200
    body = response.json()
    assert body["demo_mode"] is True
    assert {a["role"] for a in body["accounts"]} == {"admin", "reviewer", "citizen"}


def test_inactive_or_unknown_token_rejected(client):
    response = client.get("/api/incidents", headers={"Authorization": "Bearer abc.def.ghi"})
    # Public read still works for invalid optional credentials, but protected routes reject them.
    assert response.status_code == 200
    assert client.get("/api/notifications", headers={"Authorization": "Bearer abc.def.ghi"}).status_code == 401
