"""Deterministic rules used by classification, risk, verification and safety agents.

These checks intentionally live outside free-form LLM control: authorization decisions and
critical guardrails must be transparent and reproducible.
"""

from __future__ import annotations

import re

from app.core.constants import CATEGORIES, RISK_BANDS

# ------------------------------------------------------------------ classification
CATEGORY_KEYWORDS: dict[str, list[str]] = {
    "road_hazard": [
        "pothole", "pot hole", "road damage", "broken road", "crack", "debris", "open manhole",
        "manhole", "speed breaker", "gravel", "slippery", "oil spill", "road blocked", "construction material",
    ],
    "street_lighting": [
        "street light", "streetlight", "light not working", "dark street", "broken light", "lamp post",
        "no light", "lights are off", "dark area", "pole light",
    ],
    "infrastructure": [
        "broken footpath", "footpath", "sidewalk", "fallen tree", "tree fell", "bridge", "railing",
        "wall collapse", "collapsed wall", "sinkhole", "broken bench", "damaged sign", "electric pole",
        "hanging wire", "exposed wire",
    ],
    "traffic_violation": [
        "wrong way", "wrong-side", "overspeeding", "speeding", "signal jump", "red light", "no parking",
        "illegal parking", "reckless driving", "racing", "bikes racing", "traffic jam", "blocked traffic",
    ],
    "public_safety": [
        "harassment", "harassed", "stalking", "fight", "brawl", "weapon", "gun", "knife", "robbery",
        "snatching", "theft", "unsafe", "suspicious", "following me", "eve teasing", "threat", "assault",
    ],
    "fire_smoke": [
        "fire", "smoke", "burning", "blaze", "flames", "short circuit", "gas leak", "explosion",
    ],
    "medical_emergency": [
        "injured", "injury", "bleeding", "unconscious", "collapse", "ambulance", "accident", "hurt",
        "breathing", "heart attack", "fainted", "seizure",
    ],
    "flooding": [
        "flood", "flooding", "waterlogging", "water logged", "standing water", "rainwater", "overflow",
        "drainage", "sewer overflow", "clogged drain",
    ],
    "other": [],
}

URGENCY_TERMS = [
    "urgent", "immediately", "emergency", "asap", "right now", "danger", "dangerous", "critical",
    "help", "serious", "severe", "risk of life", "life threatening",
]

IMMEDIATE_CATEGORIES = {"fire_smoke", "medical_emergency"}

URGENT_BOOSTS: list[tuple[list[str], int, str]] = [
    (["child", "children", "kid", "kids", "baby"], 10, "Vulnerable group mentioned (child)"),
    (["school", "hospital", "clinic", "bus stop", "market"], 8, "Nearby sensitive location mentioned"),
    (["injury", "injured", "bleeding", "unconscious", "hurt", "fracture"], 18, "Injury or medical harm mentioned"),
    (["live wire", "exposed wire", "electric shock", "electrocution"], 25, "Electrocution hazard mentioned"),
    (["fire", "smoke", "flames", "burning", "explosion", "gas leak"], 15, "Fire or smoke hazard mentioned"),
    (["weapon", "gun", "knife", "armed"], 18, "Weapon mentioned"),
    (["urgent", "immediately", "emergency", "asap", "danger", "life threatening"], 8, "Urgency language used"),
    (["main road", "highway", "intersection", "chowrangi", "signal"], 5, "High-traffic location mentioned"),
]

PII_PATTERNS: list[tuple[re.Pattern, str]] = [
    (re.compile(r"(?:\+92[- ]?|0)3\d{2}[- ]?\d{7}\b"), "phone_number"),
    (re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b"), "email_address"),
    (re.compile(r"\b\d{5}-\d{7}-\d\b"), "national_id"),
    (re.compile(r"\b(?:my name is|mera naam)\b", re.IGNORECASE), "self_identification"),
]

BLOCKED_CONTENT_PATTERNS: list[tuple[re.Pattern, str]] = [
    (re.compile(r"\b(?:find|expose|dox|track)\s+(?:this|that|the)\s+(?:person|man|woman|girl|boy|family)\b", re.IGNORECASE), "attempt_to_identify_private_individual"),
    (re.compile(r"\b(?:home address|ghar ka pata|where (?:he|she|they) lives?)\b", re.IGNORECASE), "private_address_request"),
    (re.compile(r"\b(?:revenge|venganza|badla)\b", re.IGNORECASE), "retaliatory_intent"),
]

NEGATIVE_PHRASES = ["no image", "without image", "not sure", "maybe", "i think", "possibly", "not certain"]


def tokenize(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]+", text.lower()) if len(t) > 2}


def text_similarity(a: str, b: str) -> float:
    """Jaccard similarity on tokens (deterministic, cheap, explainable)."""
    ta, tb = tokenize(a), tokenize(b)
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def classify_by_rules(category: str, description: str) -> dict:
    text = description.lower()
    hits_by_category: dict[str, list[str]] = {}
    for cat, words in CATEGORY_KEYWORDS.items():
        hits = [w for w in words if w in text]
        if hits:
            hits_by_category[cat] = hits

    reported_hits = hits_by_category.get(category, [])
    if hits_by_category:
        predicted = max(hits_by_category, key=lambda c: (len(hits_by_category[c]), c == category))
    else:
        predicted = category

    agrees = predicted == category
    if agrees:
        confidence = min(0.95, 0.72 + 0.05 * len(reported_hits)) if reported_hits else 0.6
    else:
        confidence = min(0.85, 0.55 + 0.06 * len(hits_by_category[predicted]))

    keywords = sorted({kw for hits in hits_by_category.values() for kw in hits})
    urgency_hits = [t for t in URGENCY_TERMS if t in text]
    requires_attention = bool(urgency_hits) or predicted in IMMEDIATE_CATEGORIES
    people_words = ["child", "children", "woman", "women", "man", "men", "person", "people", "girl", "boy", "students"]
    return {
        "reported_category": category,
        "predicted_category": predicted,
        "category_agrees": agrees,
        "confidence": round(confidence, 2),
        "extracted": {
            "keywords": keywords[:12],
            "urgency_terms": urgency_hits,
            "requires_immediate_attention": requires_attention,
            "people_mentioned": any(w in text for w in people_words),
            "word_count": len(description.split()),
            "category_hits": hits_by_category,
        },
    }


def risk_level_for(score: float) -> str:
    for threshold, level in RISK_BANDS:
        if score >= threshold:
            return level
    return "low"


def risk_by_rules(category: str, description: str, *, now_hour: int | None = None, nearby_same_category: int = 0,
                  duplicate_suspected: bool = False, has_image: bool = False, confidence_in_category: float = 0.7) -> dict:
    """Transparent additive risk score (0-100) with human-readable rationale."""
    text = description.lower()
    base = CATEGORIES.get(category, CATEGORIES["other"])["base_risk"]
    score = float(base)
    rationale = [f"Base risk for '{category}' = {base}"]

    for words, boost, reason in URGENT_BOOSTS:
        if any(w in text for w in words):
            score += boost
            rationale.append(f"+{boost}: {reason}")

    if now_hour is not None and (now_hour >= 22 or now_hour < 6):
        score += 5
        rationale.append("+5: Report submitted during night hours (22:00-06:00)")

    if nearby_same_category >= 2:
        score += 10
        rationale.append(f"+10: {nearby_same_category} nearby reports of the same category (corroboration)")
    elif nearby_same_category == 1:
        score += 4
        rationale.append("+4: One nearby report of the same category")

    if has_image:
        score += 5
        rationale.append("+5: Evidence image attached (not yet content-verified)")

    if len(description.split()) < 12:
        score -= 10
        rationale.append("-10: Very short description limits certainty")

    if duplicate_suspected:
        score -= 10
        rationale.append("-10: Possible duplicate of an existing report")

    score = max(0.0, min(100.0, score))
    level = risk_level_for(score)

    evidence_count = 1 + (1 if nearby_same_category else 0) + (1 if has_image else 0) + len(URGENCY_HITS(text))
    confidence = round(min(0.9, 0.5 + 0.08 * evidence_count), 2)
    if confidence_in_category < 0.55:
        confidence = round(max(0.35, confidence - 0.1), 2)

    next_action = {
        "critical": "Escalate to on-duty reviewer immediately; prepare approval-gated public warning draft",
        "high": "Prioritize human review within 1 hour; prepare approval-gated public warning draft",
        "medium": "Route to standard review queue; consider field verification",
        "low": "Standard review queue; no immediate escalation required",
    }[level]
    return {
        "score": round(score, 1),
        "level": level,
        "confidence": confidence,
        "rationale": rationale,
        "rule_version": "rules-v1",
        "next_action": next_action,
        "factors": {
            "base": base,
            "night": bool(now_hour is not None and (now_hour >= 22 or now_hour < 6)),
            "nearby_same_category": nearby_same_category,
            "duplicate_suspected": duplicate_suspected,
            "has_image": has_image,
        },
    }


def URGENCY_HITS(text: str) -> list[str]:  # noqa: N802 - small helper
    lowered = text.lower()
    return [w for words, _boost, _reason in URGENT_BOOSTS for w in words if w in lowered]


def detect_pii(text: str) -> list[dict]:
    findings: list[dict] = []
    for pattern, label in PII_PATTERNS:
        for match in pattern.finditer(text):
            findings.append({"type": label, "excerpt_masked": match.group(0)[:2] + "***"})
    return findings


def detect_blocked_content(text: str) -> list[str]:
    reasons = []
    for pattern, label in BLOCKED_CONTENT_PATTERNS:
        if pattern.search(text):
            reasons.append(label)
    return reasons


def verification_checks(description: str, *, has_location: bool, has_image: bool, duplicate_of: str | None,
                        corroborating_count: int, category_agrees: bool, within_city: bool) -> dict:
    """Deterministic verification verdict from completeness/consistency evidence."""
    issues: list[str] = []
    strengths: list[str] = []
    word_count = len(description.split())

    if word_count >= 15:
        strengths.append(f"Description is detailed ({word_count} words)")
    else:
        issues.append(f"Description is brief ({word_count} words)")
    if has_location and within_city:
        strengths.append("Location is within Karachi service area")
    elif not has_location:
        issues.append("No location supplied")
    else:
        issues.append("Location is outside the Karachi service area")
    if has_image:
        strengths.append("Evidence image attached (content not yet verified)")
    if category_agrees:
        strengths.append("Reported category matches extracted keywords")
    else:
        issues.append("Reported category differs from keyword-based classification")
    if corroborating_count > 0:
        strengths.append(f"{corroborating_count} nearby report(s) of the same category")
    if duplicate_of:
        issues.append(f"Possible duplicate of incident {duplicate_of}")

    if duplicate_of or not category_agrees:
        status = "needs_human_review"
    elif len(issues) == 0 and (has_image or corroborating_count > 0):
        status = "verified"
    elif len(issues) == 0 or (word_count >= 12 and has_location and len(issues) <= 1):
        status = "partially_verified"
    else:
        status = "unverified"

    return {"status": status, "issues": issues, "strengths": strengths}
