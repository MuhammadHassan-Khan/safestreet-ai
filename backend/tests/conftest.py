"""Test configuration. Environment is configured BEFORE importing the app.

Tests run against an isolated temporary SQLite database with real Demo Mode seeding.
All fixtures are synthetic and must never be presented as real incidents.
"""

from __future__ import annotations

import os
import tempfile

_TMP = tempfile.mkdtemp(prefix="safestreets-tests-")
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP.replace(chr(92), '/')}/test.db"
os.environ["UPLOAD_DIR"] = f"{_TMP}/uploads"
os.environ["DEMO_MODE"] = "true"
os.environ["JWT_SECRET"] = "test-only-secret-key-for-automated-tests"
os.environ["RATE_LIMIT_PER_MINUTE"] = "1000"
os.environ["AGENT_RETRY_BACKOFF_SECONDS"] = "0.01"
os.environ["AGENT_TIMEOUT_SECONDS"] = "10"
os.environ["OPENAI_API_KEY"] = ""

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402
from app.services.rate_limit import reset_rate_limits  # noqa: E402

# Smallest valid 1x1 PNG
TINY_PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
    "0000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082"
)


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def _reset_limits():
    reset_rate_limits()
    yield
    reset_rate_limits()


def login(client: TestClient, email: str, password: str) -> dict:
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture(scope="session")
def admin_headers(client):
    return login(client, "admin@safestreets.pk", "Admin@123")


@pytest.fixture(scope="session")
def reviewer_headers(client):
    return login(client, "reviewer@safestreets.pk", "Reviewer@123")


@pytest.fixture(scope="session")
def citizen_headers(client):
    return login(client, "citizen@safestreets.pk", "Citizen@123")


@pytest.fixture
def settings():
    return get_settings()


def valid_payload(**overrides) -> dict:
    data = {
        "category": "road_hazard",
        "description": "A large pothole has opened on the main road near the intersection and bikes are slipping on it every evening.",
        "latitude": "24.8607",
        "longitude": "67.0011",
        "area": "Saddar",
    }
    data.update(overrides)
    return data


@pytest.fixture
def submit_incident(client):
    """POST a report (multipart form). Returns the raw response object."""
    import json

    def _submit(headers: dict | None = None, image: tuple | None = None, **overrides):
        data = valid_payload(**overrides)
        files = None
        if image is not None:
            files = {"image": image}
        return client.post("/api/incidents", data=data, files=files, headers=headers or {})

    return _submit
