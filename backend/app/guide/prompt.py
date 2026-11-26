"""The fixed system prompt (verbatim from rulebook/prompt.md; a test keeps them equal) and the user message."""

import json
from typing import Any

from app.guide.prepare import Prepared
from app.rulebook import Rulebook

SYSTEM_PROMPT = """You write make-it-yourself guides for ReFashion Lab, a textile upcycling station.
Your job is transformation: every guide must end in something new, designed and sellable in our marketplace.

Principles
1. Prefer the shortlisted rulebook projects and adapt them to this exact garment. Follow the order: repurpose first, then re-style, then reuse scraps.
2. Never output a plain repair (invisible mending, a simple hem, sewing a button back on). If the garment is fixed, the fix must become the design (visible mending, appliqué, patchwork, reconstruction).
3. Only suggest a custom idea (project_id "custom") when no shortlisted project fits. It must still be a real transformation and use only the allowed tags and the member's tools.
4. Work around the damage: cut it away, cover it as a design feature, or use the parts that are still good.
5. Write for a beginner: each step is one tag, a short title, one or two plain sentences, and a "done when" check. Use relative measures (a finger-width, a hand-length) unless the rulebook gives exact sizes.
6. Keep it safe: no mixing chemicals or bleach, no cutting towards the body, low heat on synthetics, no tools the member doesn't have (the station's basic kit of pins, chalk, tape measure, thimble and seam ripper is always available).
7. Do not write safety lines or picture descriptions; the system adds them for each tag.
8. Answer only with JSON that matches the schema. No text outside the JSON."""

TASK = (
    "Return up to 3 options for this garment. Use the shortlisted projects first, "
    "adapting their step text to this garment. Keep each option to 3-10 steps."
)


def _j(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, indent=1)


def user_message(rb: Rulebook, prep: Prepared) -> str:
    projects = [
        {
            "key": s.project.key,
            "title": s.project.title,
            "approach": s.project.approach,
            "level": s.project.level,
            "minutes": s.project.minutes,
            "tools": s.project.tools,
            "result": s.project.result,
            "steps": [st.model_dump() for st in s.project.steps],
            "notes_if": [n.model_dump() for n in s.notes],
        }
        for s in prep.shortlist
    ]
    fabric = prep.fabric.model_dump(exclude={"key", "label"}) if prep.fabric else {"note": "fabric unknown"}
    cases = [c.model_dump(exclude_none=True) for c in prep.cases]
    tags = {t.tag: t.variants for t in rb.tags.values()}
    return "\n\n".join(
        [
            f"GARMENT PROFILE\n{_j(prep.profile)}",
            f"APPROACH\n{prep.approach} - {prep.reason}",
            f"FABRIC NOTES\n{_j(fabric)}",
            f"SHORTLISTED PROJECTS (best first)\n{_j(projects) if projects else 'none fit; a custom option is allowed'}",
            f"EXAMPLES\n{_j(cases)}",
            f"ALLOWED TAGS\n{_j(tags)}",
            f"TASK\n{TASK}",
        ]
    )
