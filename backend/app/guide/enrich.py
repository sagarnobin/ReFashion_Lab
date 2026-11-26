"""Add what the model may never write: each step's picture and safety line, rulebook notes, and the label."""

from typing import Any, Literal

from app.guide.prepare import Prepared, Shortlisted
from app.guide.schema import LEVEL_BY_NUMBER, OptionOut, StepOut
from app.rulebook import Rulebook
from app.rulebook.loader import Project

Label = Literal["lab_verified", "lab_tailored", "ai_suggestion"]
LABEL_TEXT: dict[Label, str] = {
    "lab_verified": "Lab-verified",
    "lab_tailored": "Lab method, tailored",
    "ai_suggestion": "AI suggestion",
}


def picture_key(rb: Rulebook, tag: str, variant: str | None) -> str:
    """tag-variant.svg when the variant has its own picture, else tag.svg (tags.json picture_rules)."""
    t = rb.tags[tag]
    return f"{tag}-{variant}" if variant and variant in t.variants else tag


def picture_alt(rb: Rulebook, tag: str, variant: str | None) -> str:
    """The picture's description from tags.json, used as its alt text."""
    pics = rb.tags[tag].picture
    return pics.get(variant or "") or pics.get("default") or next(iter(pics.values()), tag)


def _step(rb: Rulebook, n: int, s: StepOut, note: str | None) -> dict[str, Any]:
    return {
        "no": n,
        "tag": s.tag,
        "variant": s.variant,
        "picture": picture_key(rb, s.tag, s.variant),
        "picture_alt": picture_alt(rb, s.tag, s.variant),
        "title": s.title,
        "text": s.text,
        "done_when": s.done_when,
        "safety": rb.tags[s.tag].safety,
        "tools": rb.tags[s.tag].tools,
        "note": note,
    }


def _notes_by_step(project: Project | None, item: Shortlisted | None, steps: list[StepOut]) -> dict[int, str]:
    """Rulebook notes_if attach to a step number of the template. When the model adapted the project, a note
    is kept only if that step still carries the template's tag, so a note never lands on the wrong step."""
    if project is None or item is None:
        return {}
    out: dict[int, str] = {}
    for note in item.notes:
        if note.step <= len(steps) and steps[note.step - 1].tag == project.steps[note.step - 1].tag:
            out.setdefault(note.step, note.note)
    return out


def enrich_option(rb: Rulebook, prep: Prepared, opt: OptionOut, label: Label) -> dict[str, Any]:
    item = next((s for s in prep.shortlist if s.project.key == opt.project_id), None)
    project = item.project if item else None
    notes = _notes_by_step(project, item, opt.steps)
    return {
        "project_id": opt.project_id,
        "title": opt.title,
        "why": opt.why,
        "level": opt.level,
        "minutes": opt.minutes,
        "tools": opt.tools,
        "label": label,
        "label_text": LABEL_TEXT[label],
        "category": project.category if project else None,
        "steps": [_step(rb, n, s, notes.get(n)) for n, s in enumerate(opt.steps, start=1)],
    }


def label_for(opt: OptionOut) -> Label:
    return "ai_suggestion" if opt.project_id == "custom" else "lab_tailored"


def template_option(rb: Rulebook, prep: Prepared, item: Shortlisted) -> dict[str, Any]:
    """Rulebook-only fallback: the project's own template steps, untailored, labelled Lab-verified."""
    p = item.project
    opt = OptionOut(
        project_id=p.key,
        title=p.title,
        why=p.result,
        level=LEVEL_BY_NUMBER.get(p.level, "beginner"),
        minutes=p.minutes,
        tools=p.tools,
        steps=[StepOut(**s.model_dump()) for s in p.steps],
    )
    return enrich_option(rb, prep, opt, "lab_verified")
