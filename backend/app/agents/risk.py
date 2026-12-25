from __future__ import annotations

from app.agents.context import AgentContext
from app.agents.rules import risk_by_rules
from app.schemas.schemas import AgentResult


def _karachi_hour(ctx: AgentContext) -> int | None:
    if ctx.created_at is None:
        return None
    # Pakistan Standard Time is UTC+5 (no DST).
    hour_utc = ctx.created_at.hour
    return (hour_utc + 5) % 24


async def run(ctx: AgentContext) -> AgentResult:
    classification = (ctx.prior.get("classification") or {}).get("data", {})
    geo = (ctx.prior.get("geospatial") or {}).get("data", {})
    verification = (ctx.prior.get("verification") or {}).get("data", {})

    result = risk_by_rules(
        ctx.category,
        ctx.description,
        now_hour=_karachi_hour(ctx),
        nearby_same_category=int(geo.get("nearby_same_category", 0)),
        duplicate_suspected=bool(verification.get("duplicate_of")),
        has_image=ctx.has_image,
        confidence_in_category=float(classification.get("confidence", 0.7)),
    )

    summary = (
        f"Risk level {result['level']} (score {result['score']}/100, confidence {result['confidence']:.2f}). "
        f"{result['next_action']}."
    )
    return AgentResult(
        agent_id="risk_assessment",
        status="completed",
        summary=summary,
        data={
            "level": result["level"],
            "score": result["score"],
            "confidence": result["confidence"],
            "rationale": result["rationale"],
            "factors": result["factors"],
            "rule_version": result["rule_version"],
            "next_action": result["next_action"],
            "disclaimer": "Rule-based estimate for triage only; not a validated predictive risk model.",
        },
        confidence=result["confidence"],
    )
