from __future__ import annotations

from app.agents.context import AgentContext
from app.agents.rules import detect_blocked_content, detect_pii
from app.schemas.schemas import AgentResult

# Actions an agent may NEVER take autonomously. Always human-gated.
HUMAN_APPROVAL_ACTIONS = [
    "send_public_alert",
    "send_external_notification",
    "contact_emergency_services",
    "contact_law_enforcement",
]
ALWAYS_BLOCKED_AUTOMATIC_ACTIONS = [
    "contact_emergency_services_automatically",
    "contact_law_enforcement_automatically",
    "send_public_alert_without_human_approval",
    "identify_or_profile_individuals",
]


async def run(ctx: AgentContext) -> AgentResult:
    classification = (ctx.prior.get("classification") or {}).get("data", {})
    geo = (ctx.prior.get("geospatial") or {}).get("data", {})
    risk = (ctx.prior.get("risk_assessment") or {}).get("data", {})
    verification = (ctx.prior.get("verification") or {}).get("data", {})

    reasons: list[str] = []
    pii = detect_pii(ctx.description)
    blocked_content = detect_blocked_content(ctx.description)

    if blocked_content:
        reasons.append("Content policy flag: " + ", ".join(blocked_content))
    if pii:
        reasons.append("Potential personal data detected in the report text (" + ", ".join(sorted({p["type"] for p in pii})) + "); redact before any public display")
    if not geo.get("within_city", True):
        reasons.append("Location is outside the Karachi service area")
    if verification.get("duplicate_of"):
        reasons.append(f"Possible duplicate of {verification['duplicate_of']} requires human review")
    if not classification.get("category_agrees", True):
        reasons.append("Reported category disagrees with classification; human confirmation required")
    if float(risk.get("confidence", 0.0)) < 0.55:
        reasons.append("Risk confidence is low; human judgement required")

    if blocked_content:
        decision = "blocked"
    elif reasons:
        decision = "human_review"
    else:
        decision = "approved"

    risk_level = risk.get("level", "low")
    internal_notification_permitted = decision != "blocked"
    public_alert_permitted = decision == "approved" and risk_level in ("high", "critical")
    response_draft_permitted = decision in ("approved", "human_review") and risk_level in ("high", "critical")

    permitted_actions = []
    if internal_notification_permitted:
        permitted_actions.append("prepare_internal_notification")
    if response_draft_permitted:
        permitted_actions.append("draft_response_recommendations")
    if public_alert_permitted:
        permitted_actions.append("prepare_public_alert_draft")

    if decision == "approved":
        summary = (
            f"Safety checks passed. Internal notifications permitted; public alert draft "
            f"{'permitted (pending human approval)' if public_alert_permitted else 'not indicated for this risk level'}."
        )
    elif decision == "human_review":
        summary = "Human review required before any public-facing action: " + "; ".join(reasons) + "."
    else:
        summary = "Blocked by content policy: " + "; ".join(reasons) + ". No public-facing action permitted."

    return AgentResult(
        agent_id="safety_compliance",
        status="completed",
        summary=summary,
        data={
            "decision": decision,
            "reasons": reasons,
            "pii_findings": pii,
            "blocked_content_flags": blocked_content,
            "permitted_actions": permitted_actions,
            "public_alert_permitted": public_alert_permitted,
            "response_draft_permitted": response_draft_permitted,
            "human_approval_required_for": HUMAN_APPROVAL_ACTIONS,
            "blocked_automatic_actions": ALWAYS_BLOCKED_AUTOMATIC_ACTIONS,
            "external_actions_taken": [],
            "requires_human_approval": True,
        },
        confidence=0.95,
    )
