from __future__ import annotations

from app.agents.context import AgentContext
from app.core.constants import CATEGORIES
from app.schemas.schemas import AgentResult

DISCLAIMER = (
    "Draft only. Not sent to the public or any emergency service. An authorized human must review "
    "and explicitly approve before anything is published."
)

_STEPS_BY_CATEGORY = {
    "fire_smoke": ["Alert nearby residents to stay clear of smoke", "Keep access routes clear for emergency responders", "Do not attempt to fight a large fire without training"],
    "medical_emergency": ["Keep the area clear and do not move an injured person unless in immediate danger", "Request a qualified first-aider or ambulance through the appropriate authority", "Record what was observed without identifying individuals"],
    "flooding": ["Advise residents to avoid standing water and open drains", "Report the location to the local municipal authority", "Monitor for submerged hazards"],
    "public_safety": ["Increase visible presence/review by the relevant authority", "Advise residents to use well-lit main routes", "Preserve privacy of any reporter or bystander"],
    "road_hazard": ["Place a temporary warning if safe to do so", "Notify the relevant road maintenance authority", "Advise drivers to reduce speed near the hazard"],
    "traffic_violation": ["Notify traffic management for enforcement review", "Advise pedestrians to use alternate crossings", "Do not confront violators"],
    "street_lighting": ["Report the outage to the relevant utility", "Advise residents to avoid unlit stretches after dark"],
    "infrastructure": ["Cordon off the hazard if safe", "Notify the responsible municipal department for repair"],
    "flooding_other": ["Monitor the situation"],
}
_DEFAULT_STEPS = ["Route to the appropriate municipal department", "Monitor for new corroborating reports", "Escalate if conditions worsen"]


async def run(ctx: AgentContext) -> AgentResult:
    risk = (ctx.prior.get("risk_assessment") or {}).get("data", {})
    safety = (ctx.prior.get("safety_compliance") or {}).get("data", {})
    geo = (ctx.prior.get("geospatial") or {}).get("data", {})
    cls = (ctx.prior.get("classification") or {}).get("data", {})

    level = risk.get("level", "low")
    permitted = bool(safety.get("response_draft_permitted")) and bool(safety.get("public_alert_permitted", False))
    draft_alert = None
    label = CATEGORIES.get(ctx.category, {}).get("label", ctx.category)
    area = geo.get("zone_name") or ctx.area or "Karachi"
    steps = _STEPS_BY_CATEGORY.get(ctx.category, _DEFAULT_STEPS)

    if permitted:
        public_lat = geo.get("public_location", {}).get("public_latitude")
        public_lng = geo.get("public_location", {}).get("public_longitude")
        location_hint = f"Approximate area: {area}" + (
            f" (grid {public_lat}, {public_lng})" if public_lat is not None and public_lng is not None else ""
        )
        draft_alert = {
            "title": f"Safety advisory: {label} near {area}",
            "message": (
                f"[DRAFT - PENDING APPROVAL] {level.title()} risk indication for {label} near {area}. "
                f"{location_hint}. Reported: {ctx.description[:220]}. "
                "Residents are advised to stay cautious and follow guidance from local authorities. "
                "This is based on a citizen report that has not been independently confirmed."
            ),
            "urdu_summary": f"احتیاط: {area} کے قریب {label} کی اطلاع موصول ہوئی ہے۔ محتاط رہیں۔",
            "audience": "public",
            "location_hint": location_hint,
            "level": level,
            "status": "draft_pending_approval",
        }

    summary = (
        "Prepared an approval-gated public alert draft and response recommendations."
        if draft_alert
        else "No public alert draft prepared (risk level or safety gate does not permit it); response recommendations only."
    )
    if level in ("high", "critical") and safety.get("public_alert_permitted") is False:
        reasons = safety.get("reasons") or []
        if reasons:
            summary += " Outstanding safety flags: " + "; ".join(reasons) + "."

    return AgentResult(
        agent_id="emergency_response",
        status="completed",
        summary=summary,
        data={
            "level": level,
            "risk_requires_escalation": level in ("high", "critical"),
            "response_summary": f"{label} report in {area} assessed as {level} risk. " + risk.get("next_action", ""),
            "recommended_steps": steps,
            "draft_alert": draft_alert,
            "draft_prepared": draft_alert is not None,
            "disclaimer": DISCLAIMER,
            "external_contact_made": False,
            "urgency_terms": cls.get("urgency_terms", []),
        },
        confidence=0.7,
    )
