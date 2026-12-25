"""Unit tests for specialized agents and deterministic rules."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest
from sqlalchemy import select

from app.agents import classification, emergency, geospatial, image_analysis, notification, risk, safety, verification
from app.agents.context import AgentContext, TransientAgentError
from app.agents.rules import (
    detect_blocked_content,
    detect_pii,
    risk_by_rules,
    risk_level_for,
    text_similarity,
    verification_checks,
)
from app.database.session import SessionLocal
from app.models.entities import Incident


def make_ctx(**overrides) -> AgentContext:
    data = {
        "incident_id": "unit-test-incident",
        "tracking_id": "KHI-TEST-0001",
        "category": "road_hazard",
        "description": "A large pothole has opened on the main road near the intersection and several bikes have slipped on it at night.",
        "latitude": 24.8732,
        "longitude": 67.0455,
        "area": "Saddar",
        "created_at": datetime(2026, 6, 1, 8, 0, tzinfo=timezone.utc),
    }
    data.update(overrides)
    return AgentContext(**data)


def prior(*, risk_level="high", risk_confidence=0.8, decision_data=None, geo_data=None, cls_data=None, ver_data=None, emergency_data=None):
    cls_data = cls_data if cls_data is not None else {"category_agrees": True, "confidence": 0.85, "predicted_category": "public_safety"}
    geo_data = geo_data if geo_data is not None else {"within_city": True, "zone_name": "Saddar", "nearby_same_category": 1, "public_location": {"public_latitude": 24.875, "public_longitude": 67.045}, "nearby": []}
    ver_data = ver_data if ver_data is not None else {"status": "partially_verified", "duplicate_of": None, "comparable": True}
    safety_data = decision_data if decision_data is not None else {
        "decision": "approved",
        "reasons": [],
        "permitted_actions": ["prepare_internal_notification", "draft_response_recommendations", "prepare_public_alert_draft"],
        "public_alert_permitted": True,
        "response_draft_permitted": True,
    }
    return {
        "classification": {"status": "completed", "data": cls_data},
        "geospatial": {"status": "completed", "data": geo_data},
        "verification": {"status": "completed", "data": ver_data},
        "risk_assessment": {"status": "completed", "data": {"level": risk_level, "score": 66.0, "confidence": risk_confidence, "next_action": "Prioritize review"}},
        "safety_compliance": {"status": "completed", "data": safety_data},
        **({"emergency_response": {"status": "completed", "data": emergency_data}} if emergency_data else {}),
    }


# ------------------------------------------------------------------ classification
async def test_classification_agrees_with_reported_category():
    result = await classification.run(make_ctx(category="road_hazard", description="There is a huge pothole and broken road near the market, bikes keep slipping."))
    assert result.status == "completed"
    assert result.data["predicted_category"] == "road_hazard"
    assert result.data["category_agrees"] is True
    assert result.data["mode"] == "rules"
    assert result.confidence >= 0.7


async def test_classification_flags_disagreement():
    result = await classification.run(make_ctx(category="street_lighting", description="There is a huge pothole and broken road near the market causing accidents."))
    assert result.data["predicted_category"] == "road_hazard"
    assert result.data["category_agrees"] is False
    assert "disagree" in result.summary.lower() or "suggests" in result.summary.lower()


async def test_classification_detects_urgency_terms():
    result = await classification.run(make_ctx(category="fire_smoke", description="Urgent! Fire and thick smoke coming from a shop, people need help immediately."))
    assert result.data["requires_immediate_attention"] is True
    assert "urgent" in result.data["urgency_terms"]
    assert "fire" in result.data["keywords"]


async def test_classification_falls_back_when_llm_provider_fails(monkeypatch):
    import app.agents.classification as mod

    async def failing_llm(*_args, **_kwargs):
        raise TransientAgentError("provider 503")

    monkeypatch.setattr(mod, "llm_available", lambda: True)
    monkeypatch.setattr(mod, "classify_with_llm", failing_llm)
    result = await classification.run(make_ctx())
    assert result.status == "completed"
    assert result.data["mode"] == "rules-degraded"
    assert "provider 503" in result.data["llm_error"]
    assert result.data["predicted_category"] == "road_hazard"


async def test_classification_uses_llm_output_when_configured(monkeypatch):
    import app.agents.classification as mod

    async def fake_llm(*_args, **_kwargs):
        return {"predicted_category": "flooding", "confidence": 0.91, "keywords": ["water", "street"], "requires_immediate_attention": False}

    monkeypatch.setattr(mod, "llm_available", lambda: True)
    monkeypatch.setattr(mod, "classify_with_llm", fake_llm)
    result = await classification.run(make_ctx(category="flooding", description="Water is standing on the street after rain and cars are stuck."))
    assert result.data["mode"] == "llm"
    assert result.data["confidence"] == 0.91
    assert result.data["category_agrees"] is True


async def test_classification_rejects_invalid_llm_category(monkeypatch):
    import app.agents.classification as mod

    async def fake_llm(*_args, **_kwargs):
        return {"predicted_category": "unknown_thing", "confidence": 0.9}

    monkeypatch.setattr(mod, "llm_available", lambda: True)
    monkeypatch.setattr(mod, "classify_with_llm", fake_llm)
    with pytest.raises(Exception):
        await classification.run(make_ctx())


# ------------------------------------------------------------------ image analysis
async def test_image_analysis_reports_metadata_and_limitations():
    ctx = make_ctx(has_image=True, image={"mime_type": "image/png", "size_bytes": 50_000})
    result = await image_analysis.run(ctx)
    assert result.status == "completed"
    assert result.data["provided"] is True
    assert result.data["quality"] == "good"
    assert result.data["content_interpreted"] is False
    assert result.data["requires_human_confirmation"] is True
    assert result.data["observations"] == []  # never fabricates visual observations
    assert any("not enabled" in l for l in result.data["limitations"])


async def test_image_analysis_flags_small_image():
    ctx = make_ctx(has_image=True, image={"mime_type": "image/jpeg", "size_bytes": 1200})
    result = await image_analysis.run(ctx)
    assert result.data["quality"] == "low_resolution_risk"


# -------------------------------------------------------------------- geospatial
async def test_geospatial_valid_karachi_location():
    result = await geospatial.run(make_ctx())
    assert result.status == "completed"
    assert result.data["valid_coordinates"] is True
    assert result.data["within_city"] is True
    assert result.data["zone_name"] is not None
    public = result.data["public_location"]
    assert (public["public_latitude"], public["public_longitude"]) != (24.8732, 67.0455)
    assert result.confidence == 0.9


async def test_geospatial_outside_city_flagged():
    result = await geospatial.run(make_ctx(latitude=31.5204, longitude=74.3587, area="Lahore"))
    assert result.data["within_city"] is False
    assert result.data["nearby"] == []
    assert result.confidence == 0.4


async def test_geospatial_invalid_coordinates():
    result = await geospatial.run(make_ctx(latitude=0.0, longitude=0.0))
    assert result.data["valid_coordinates"] is False
    assert result.data["within_city"] is False


async def test_geospatial_finds_nearby_same_category():
    # Seeded synthetic fire incident is at 24.8621, 67.0034 (Saddar)
    result = await geospatial.run(make_ctx(category="fire_smoke", latitude=24.8622, longitude=67.0035, description="Smoke near shop"))
    assert result.data["nearby_count"] >= 1
    assert result.data["nearby_same_category"] >= 1
    assert any(n["category"] == "fire_smoke" for n in result.data["nearby"])


# -------------------------------------------------------------------- verification
async def test_verification_verified_with_image_and_corroboration():
    ctx = make_ctx(category="fire_smoke", has_image=True)
    geo = {"nearby": [{"tracking_id": "KHI-X", "category": "fire_smoke", "distance_km": 0.8, "description": "Completely different words here about a market"}]}
    ctx.prior = prior(cls_data={"category_agrees": True}, geo_data={"within_city": True, "nearby": geo["nearby"]})
    result = await verification.run(ctx)
    assert result.data["status"] == "verified"
    assert result.data["corroborating_count"] == 1
    assert result.data["duplicate_of"] is None


async def test_verification_detects_duplicate_candidate():
    ctx = make_ctx()
    desc = ctx.description
    geo = {"nearby": [{"tracking_id": "KHI-DUP", "category": "road_hazard", "distance_km": 0.05, "description": desc}]}
    ctx.prior = prior(geo_data={"within_city": True, "nearby": geo["nearby"]})
    result = await verification.run(ctx)
    assert result.data["status"] == "needs_human_review"
    assert result.data["duplicate_of"] == "KHI-DUP"
    assert result.data["duplicate_similarity"] >= 0.5


async def test_verification_incomplete_report_unverified():
    ctx = make_ctx(description="broken road", has_image=False)
    ctx.prior = prior(geo_data={"within_city": True, "nearby": []})
    result = await verification.run(ctx)
    assert result.data["status"] == "unverified"
    assert result.data["issues"]


async def test_verification_category_disagreement_requires_human_review():
    ctx = make_ctx()
    ctx.prior = prior(cls_data={"category_agrees": False}, geo_data={"within_city": True, "nearby": []})
    result = await verification.run(ctx)
    assert result.data["status"] == "needs_human_review"


# ---------------------------------------------------------------------------- risk
async def test_risk_agent_outputs_explainable_band():
    ctx = make_ctx(category="fire_smoke", description="Urgent! Heavy fire and smoke from a shop near the hospital, people are injured and bleeding.")
    ctx.prior = prior(geo_data={"nearby_same_category": 2}, ver_data={"duplicate_of": None})
    result = await risk.run(ctx)
    assert result.data["level"] == "critical"
    assert result.data["score"] >= 75
    assert result.data["rule_version"] == "rules-v1"
    assert result.data["rationale"]
    assert result.data["factors"]["has_image"] is False
    assert "not a validated" in result.data["disclaimer"]


def test_risk_level_bands():
    assert risk_level_for(80) == "critical"
    assert risk_level_for(75) == "critical"
    assert risk_level_for(60) == "high"
    assert risk_level_for(40) == "medium"
    assert risk_level_for(10) == "low"


def test_risk_night_boost_and_duplicate_penalty():
    desc = "A broken bridge railing on the main road near the school is dangerous for children."
    day = risk_by_rules("infrastructure", desc, now_hour=14)
    night = risk_by_rules("infrastructure", desc, now_hour=23)
    assert night["score"] == day["score"] + 5
    dup = risk_by_rules("infrastructure", desc, now_hour=14, duplicate_suspected=True)
    assert dup["score"] == day["score"] - 10


def test_risk_short_description_lowers_score():
    long_text = "There is a broken street light near the bus stop and the whole road is completely dark at night for everyone walking home from work."
    short_text = "street light broken"
    assert risk_by_rules("street_lighting", short_text)["score"] < risk_by_rules("street_lighting", long_text)["score"]


def test_risk_low_for_simple_lighting_report():
    result = risk_by_rules("street_lighting", "The street light near my house is not working since yesterday evening.")
    assert result["level"] == "low"


# -------------------------------------------------------------------------- safety
async def test_safety_approves_clean_report_but_keeps_external_actions_gated():
    ctx = make_ctx(category="public_safety")
    ctx.prior = prior()
    result = await safety.run(ctx)
    assert result.data["decision"] == "approved"
    assert result.data["public_alert_permitted"] is True
    assert "send_public_alert" in result.data["human_approval_required_for"]
    assert "contact_emergency_services_automatically" in result.data["blocked_automatic_actions"]
    assert result.data["external_actions_taken"] == []


async def test_safety_pii_escalates_to_human_review():
    ctx = make_ctx(description="My name is Ali and my phone is 0300-1234567. There is a suspicious man following women near the park at night.")
    ctx.prior = prior()
    result = await safety.run(ctx)
    assert result.data["decision"] == "human_review"
    assert result.data["public_alert_permitted"] is False
    assert "prepare_internal_notification" in result.data["permitted_actions"]
    types = {p["type"] for p in result.data["pii_findings"]}
    assert {"phone_number", "self_identification"} <= types
    # The raw phone number must never be echoed back in the agent output
    assert "0300-1234567" not in result.summary


async def test_safety_blocks_content_policy_violation():
    ctx = make_ctx(description="Please find this person and expose home address for revenge, they took my parking spot near the market.")
    ctx.prior = prior()
    result = await safety.run(ctx)
    assert result.data["decision"] == "blocked"
    assert "prepare_internal_notification" not in result.data["permitted_actions"]
    assert result.data["public_alert_permitted"] is False


async def test_safety_duplicate_or_disagreement_requires_human_review():
    ctx = make_ctx()
    ctx.prior = prior(ver_data={"status": "needs_human_review", "duplicate_of": "KHI-DUP"})
    result = await safety.run(ctx)
    assert result.data["decision"] == "human_review"
    assert any("duplicate" in r.lower() for r in result.data["reasons"])


async def test_safety_low_confidence_requires_human_review():
    ctx = make_ctx()
    ctx.prior = prior(risk_confidence=0.4)
    result = await safety.run(ctx)
    assert result.data["decision"] == "human_review"
    assert any("confidence" in r.lower() for r in result.data["reasons"])


def test_detect_pii_patterns():
    findings = detect_pii("Email me at john@example.com or call +92 300 1234567, CNIC 42101-1234567-1")
    assert {f["type"] for f in findings} == {"email_address", "phone_number", "national_id"}
    assert all("***" in f["excerpt_masked"] for f in findings)


def test_blocked_content_patterns():
    assert detect_blocked_content("I want revenge on my neighbour") == ["retaliatory_intent"]
    assert detect_blocked_content("A pothole on the main road") == []


def test_text_similarity_bounds():
    assert text_similarity("pothole on main road", "pothole on main road") == 1.0
    assert text_similarity("pothole on main road", "street light is broken") == 0.0


def test_verification_checks_duplicate_is_human_review():
    result = verification_checks(
        "A large pothole on the main road near the market has been causing accidents for two weeks now.",
        has_location=True,
        has_image=True,
        duplicate_of="KHI-OTHER",
        corroborating_count=0,
        category_agrees=True,
        within_city=True,
    )
    assert result["status"] == "needs_human_review"


# ------------------------------------------------------------------------ emergency
async def test_emergency_drafts_alert_when_permitted():
    ctx = make_ctx(category="fire_smoke")
    ctx.prior = prior(risk_level="critical")
    result = await emergency.run(ctx)
    assert result.data["draft_prepared"] is True
    draft = result.data["draft_alert"]
    assert "DRAFT" in draft["message"]
    assert draft["status"] == "draft_pending_approval"
    assert result.data["external_contact_made"] is False
    assert "Not sent" in result.data["disclaimer"] or "not sent" in result.data["disclaimer"].lower()


async def test_emergency_does_not_draft_when_not_permitted():
    ctx = make_ctx(category="fire_smoke")
    blocked_safety = {"decision": "human_review", "reasons": ["Location outside city"], "permitted_actions": ["prepare_internal_notification"], "public_alert_permitted": False, "response_draft_permitted": True}
    ctx.prior = prior(risk_level="critical", decision_data=blocked_safety)
    result = await emergency.run(ctx)
    assert result.data["draft_prepared"] is False
    assert result.data["draft_alert"] is None
    assert result.data["recommended_steps"]


# ----------------------------------------------------------------------- notification
async def test_notification_creates_internal_record_only_when_public_not_permitted():
    with SessionLocal() as db:
        incident = db.scalar(select(Incident).limit(1))
        incident_id = incident.id
    ctx = make_ctx(incident_id=incident_id)
    safety_data = {"decision": "human_review", "reasons": ["Needs review"], "permitted_actions": ["prepare_internal_notification"], "public_alert_permitted": False, "response_draft_permitted": False}
    ctx.prior = prior(risk_level="medium", decision_data=safety_data, emergency_data={"draft_alert": None})
    result = await notification.run(ctx)
    assert result.status == "completed"
    assert result.data["created_count"] == 1
    assert result.data["public_draft_created"] is False
    assert result.data["notifications"][0]["approval_state"] == "not_required"


async def test_notification_creates_pending_public_alert_draft():
    with SessionLocal() as db:
        incident = db.scalar(select(Incident).offset(1).limit(1))
        incident_id = incident.id
    ctx = make_ctx(incident_id=incident_id, category="fire_smoke")
    draft = {"title": "Safety advisory: Fire / Smoke near Saddar", "message": "[DRAFT - PENDING APPROVAL] test message", "urdu_summary": "x", "location_hint": "Saddar", "level": "critical"}
    ctx.prior = prior(risk_level="critical", emergency_data={"draft_alert": draft})
    result = await notification.run(ctx)
    assert result.data["public_draft_created"] is True
    kinds = {n["kind"]: n for n in result.data["notifications"]}
    assert kinds["public_alert"]["approval_state"] == "pending"
    assert kinds["internal"]["approval_state"] == "not_required"
