from __future__ import annotations

from app.agents.context import AgentContext, AgentValidationError, TransientAgentError
from app.agents.llm import classify_with_llm, llm_available
from app.agents.rules import classify_by_rules
from app.core.constants import CATEGORIES
from app.schemas.schemas import AgentResult


async def run(ctx: AgentContext) -> AgentResult:
    rules = classify_by_rules(ctx.category, ctx.description)
    data = {**rules, "mode": "rules"}

    if llm_available():
        try:
            llm = await classify_with_llm(ctx.description, ctx.category)
            predicted = llm.get("predicted_category")
            if predicted not in CATEGORIES:
                raise AgentValidationError(f"LLM returned unknown category: {predicted!r}")
            confidence = max(0.0, min(1.0, float(llm.get("confidence", 0.5))))
            data.update(
                {
                    "predicted_category": predicted,
                    "category_agrees": predicted == ctx.category,
                    "confidence": round(confidence, 2),
                    "keywords": list(llm.get("keywords", []))[:12],
                    "requires_immediate_attention": bool(
                        llm.get("requires_immediate_attention", rules["extracted"]["requires_immediate_attention"])
                    ),
                    "mode": "llm",
                    "llm_model": llm.get("model"),
                }
            )
        except TransientAgentError as exc:
            # Degrade transparently to deterministic rules; never invent model evidence.
            data["mode"] = "rules-degraded"
            data["llm_error"] = str(exc)

    extracted = data["extracted"]
    summary = (
        f"Reported '{ctx.category}'; keyword analysis suggests '{data['predicted_category']}' "
        f"(confidence {data['confidence']:.2f}, mode: {data['mode']})."
    )
    if not data["category_agrees"]:
        summary += " Category disagreement flagged for reviewer."

    return AgentResult(
        agent_id="classification",
        status="completed",
        summary=summary,
        data={
            "predicted_category": data["predicted_category"],
            "reported_category": ctx.category,
            "category_agrees": data["category_agrees"],
            "confidence": data["confidence"],
            "keywords": extracted.get("keywords", []),
            "urgency_terms": extracted.get("urgency_terms", []),
            "requires_immediate_attention": data.get(
                "requires_immediate_attention", extracted.get("requires_immediate_attention", False)
            ),
            "people_mentioned": extracted.get("people_mentioned", False),
            "word_count": extracted.get("word_count", len(ctx.description.split())),
            "mode": data["mode"],
            **({"llm_error": data["llm_error"]} if "llm_error" in data else {}),
        },
        confidence=data["confidence"],
    )
