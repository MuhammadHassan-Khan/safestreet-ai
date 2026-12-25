from __future__ import annotations

from app.agents.context import AgentContext
from app.agents.rules import text_similarity, verification_checks
from app.schemas.schemas import AgentResult

DUPLICATE_DISTANCE_KM = 0.3
DUPLICATE_SIMILARITY = 0.5


async def run(ctx: AgentContext) -> AgentResult:
    classification = ctx.prior.get("classification") or {}
    geo = ctx.prior.get("geospatial") or {}
    cls_data = classification.get("data", {}) if classification else {}
    geo_data = geo.get("data", {}) if geo else {}

    duplicate_of = None
    duplicate_similarity = 0.0
    nearby = geo_data.get("nearby", []) or []
    for candidate in nearby:
        if candidate.get("category") != ctx.category:
            continue
        if candidate.get("distance_km", 99) > DUPLICATE_DISTANCE_KM:
            continue
        similarity = text_similarity(ctx.description, candidate.get("description", ""))
        if similarity >= DUPLICATE_SIMILARITY and similarity > duplicate_similarity:
            duplicate_of = candidate.get("tracking_id")
            duplicate_similarity = round(similarity, 2)

    corroborating = sum(
        1
        for n in nearby
        if n.get("category") == ctx.category and n.get("tracking_id") != duplicate_of
    )

    verdict = verification_checks(
        ctx.description,
        has_location=True,
        has_image=ctx.has_image,
        duplicate_of=duplicate_of,
        corroborating_count=corroborating,
        category_agrees=bool(cls_data.get("category_agrees", True)),
        within_city=bool(geo_data.get("within_city", True)),
    )

    rationale_parts = list(verdict["strengths"]) + list(verdict["issues"])
    if duplicate_of:
        rationale_parts.append(f"Closest potential duplicate: {duplicate_of} (token similarity {duplicate_similarity:.2f})")
    rationale = "; ".join(rationale_parts) + "."

    label = verdict["status"].replace("_", " ")
    summary = f"Verification result: {label}. " + (
        f"{len(verdict['strengths'])} supporting factor(s), {len(verdict['issues'])} issue(s)."
    )
    if duplicate_of:
        summary += f" Possible duplicate of {duplicate_of} (similarity {duplicate_similarity:.2f}); routed to human review."

    return AgentResult(
        agent_id="verification",
        status="completed",
        summary=summary,
        data={
            "status": verdict["status"],
            "rationale": rationale,
            "strengths": verdict["strengths"],
            "issues": verdict["issues"],
            "duplicate_of": duplicate_of,
            "duplicate_similarity": duplicate_similarity,
            "corroborating_count": corroborating,
            "has_image": ctx.has_image,
            "claims_are_unverified": True,
        },
        confidence=0.8,
    )
