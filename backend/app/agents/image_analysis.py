from __future__ import annotations

from app.agents.context import AgentContext
from app.core.config import get_settings
from app.schemas.schemas import AgentResult


async def run(ctx: AgentContext) -> AgentResult:
    """Analyses image *metadata* only unless a vision-capable provider is explicitly configured.

    We intentionally do not claim to have "seen" content in rule-based mode: the output states
    its limitations and never fabricates observations.
    """
    image = ctx.image or {}
    mime = image.get("mime_type", "unknown")
    size_bytes = int(image.get("size_bytes", 0))
    settings = get_settings()
    allowed = mime in settings.allowed_image_types

    size_kb = round(size_bytes / 1024, 1)
    quality = "good" if size_bytes >= 20 * 1024 else "low_resolution_risk"
    if not allowed:
        quality = "unsupported_type"

    observations: list[str] = []
    limitations = [
        "Automated visual content understanding is not enabled in rule-based mode.",
        "Evidence has not been independently verified; a human reviewer must confirm what the image shows.",
        "No facial recognition or person identification is performed.",
    ]
    if quality == "low_resolution_risk":
        limitations.append("File size is small; image may be low resolution or compressed.")

    return AgentResult(
        agent_id="image_analysis",
        status="completed",
        summary=(
            f"Image attached ({mime}, {size_kb} KB). Quality check: {quality.replace('_', ' ')}. "
            "Content not interpreted automatically; flagged for human review."
        ),
        data={
            "provided": True,
            "mime_type": mime,
            "size_kb": size_kb,
            "quality": quality,
            "observations": observations,
            "limitations": limitations,
            "content_interpreted": False,
            "vision_enabled": False,
            "requires_human_confirmation": True,
        },
        confidence=0.45,
    )
