"""WebSocket authorization and real-time event delivery tests."""

from __future__ import annotations

from starlette.websockets import WebSocketDisconnect

from app.services.events import bus


def _token(headers: dict) -> str:
    return headers["Authorization"].split(" ", 1)[1]


def test_ws_agents_connects_with_valid_token(client, admin_headers):
    with client.websocket_connect(f"/ws/agents?token={_token(admin_headers)}") as ws:
        hello = ws.receive_json()
        assert hello["type"] == "connection.established"
        assert hello["event_id"]
        assert hello["timestamp"]
        assert hello["details"]["channel"] == "agents"
        assert hello["details"]["client"]["role"] == "admin"


def test_ws_incidents_allows_demo_anonymous_subscriber(client):
    with client.websocket_connect("/ws/incidents") as ws:
        hello = ws.receive_json()
        assert hello["type"] == "connection.established"
        assert hello["details"]["client"]["role"] == "demo_anonymous"
        assert hello["details"]["demo_mode"] is True


def test_ws_rejects_invalid_token_even_in_demo_mode(client):
    with pytest_raises_ws(4401):
        with client.websocket_connect("/ws/agents?token=not-a-valid-jwt") as ws:
            ws.receive_json()


def test_ws_rejects_anonymous_when_demo_mode_disabled(client, monkeypatch, settings):
    monkeypatch.setattr(settings, "demo_mode", False)
    with pytest_raises_ws(4401):
        with client.websocket_connect("/ws/agents") as ws:
            ws.receive_json()


def test_ws_requires_auth_when_demo_mode_disabled_even_for_valid_token(client, monkeypatch, settings, admin_headers):
    # Valid token must still work when Demo Mode is off
    monkeypatch.setattr(settings, "demo_mode", False)
    with client.websocket_connect(f"/ws/agents?token={_token(admin_headers)}") as ws:
        hello = ws.receive_json()
        assert hello["type"] == "connection.established"
        assert hello["details"]["demo_mode"] is False


def test_ws_agents_streams_real_workflow_events(client, admin_headers, submit_incident):
    with client.websocket_connect(f"/ws/agents?token={_token(admin_headers)}") as ws:
        assert ws.receive_json()["type"] == "connection.established"
        response = submit_incident()
        assert response.status_code == 201
        workflow_id = response.json()["workflow_id"]
        received = []
        for _ in range(60):
            event = ws.receive_json()
            received.append(event)
            if event["type"] == "workflow.completed" and event["workflow_id"] == workflow_id:
                break
        types = [e["type"] for e in received]
        assert "workflow.started" in types
        assert "agent.started" in types
        assert "agent.completed" in types
        assert "workflow.completed" in types
        workflow_events = [e for e in received if e["workflow_id"] == workflow_id]
        assert len(workflow_events) >= 8
        for event in workflow_events:
            assert event["event_id"] and event["timestamp"] and event["incident_id"]
            assert event["correlation_id"] == workflow_id


def test_ws_incidents_streams_creation_and_status_events(client, submit_incident):
    with client.websocket_connect("/ws/incidents") as ws:
        assert ws.receive_json()["type"] == "connection.established"
        response = submit_incident()
        incident_id = response.json()["id"]
        received = []
        for _ in range(12):
            event = ws.receive_json()
            received.append(event)
            if event["type"] in ("incident.status_changed", "incident.workflow_completed") and event["incident_id"] == incident_id:
                break
        types = [e["type"] for e in received]
        assert "incident.created" in types
        assert any(t in types for t in ("incident.status_changed", "incident.workflow_completed"))
        created = next(e for e in received if e["type"] == "incident.created")
        assert created["details"]["tracking_id"].startswith("KHI-")


def test_ws_ping_pong(client):
    with client.websocket_connect("/ws/agents") as ws:
        ws.receive_json()
        ws.send_text("ping")
        assert ws.receive_json()["type"] == "pong"


def test_ws_connections_cleaned_up_after_disconnect(client):
    before_a, before_i = bus.agents.count, bus.incidents.count
    with client.websocket_connect("/ws/agents") as ws:
        ws.receive_json()
        assert bus.agents.count == before_a + 1
    with client.websocket_connect("/ws/incidents") as ws:
        ws.receive_json()
        assert bus.incidents.count == before_i + 1
    assert bus.agents.count == before_a
    assert bus.incidents.count == before_i


class pytest_raises_ws:
    """Small helper: asserts that opening/receiving on a rejected WebSocket closes with `code`."""

    def __init__(self, code: int):
        self.code = code

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        if exc_type is None:
            raise AssertionError("Expected the WebSocket to be rejected, but it stayed open")
        if not issubclass(exc_type, WebSocketDisconnect):
            return False
        assert exc.code == self.code, f"Expected close code {self.code}, got {exc.code}"
        return True
