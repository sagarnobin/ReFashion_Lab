"""Validation rules from rulebook/prompt.md. A bad option is dropped; no valid option left = InvalidAnswer."""

import json
import re
from typing import Any

from pydantic import ValidationError

from app.guide.prepare import Prepared
from app.guide.schema import GuideOut, OptionOut
from app.rulebook import Rulebook
from app.rulebook.loader import STATION_KIT

MAX_OPTIONS = 3
# A custom idea must be a real transformation: at least one of these tags, never a plain repair.
TRANSFORMING_TAGS = {"cut", "join", "decorate", "patch", "knot", "braid", "attach"}


class InvalidAnswer(ValueError):
    pass


def parse_json(text: str) -> Any:
    """Models sometimes wrap JSON in a code fence; accept that, nothing else."""
    t = text.strip()
    fenced = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", t, flags=re.DOTALL)
    if fenced:
        t = fenced.group(1)
    try:
        return json.loads(t)
    except json.JSONDecodeError as exc:
        raise InvalidAnswer(f"not JSON: {exc.msg}") from None


def option_problem(rb: Rulebook, prep: Prepared, opt: OptionOut) -> str | None:
    """Why an option breaks a rule, or None when it is fine."""
    if opt.project_id != "custom" and opt.project_id not in prep.shortlist_keys:
        return f"project {opt.project_id!r} was not shortlisted"
    member_tools = set(prep.profile["tools"])
    for tool in opt.tools:
        if tool not in member_tools and tool not in STATION_KIT:
            return f"tool {tool!r} is not one the member has"
    for n, step in enumerate(opt.steps, start=1):
        tag = rb.tags.get(step.tag)
        if tag is None:
            return f"step {n} uses unknown tag {step.tag!r}"
        if step.variant is not None and step.variant not in tag.variants:
            return f"step {n} uses unknown variant {step.tag}/{step.variant}"
    if opt.project_id == "custom" and not TRANSFORMING_TAGS & {s.tag for s in opt.steps}:
        return "custom option is a plain repair"
    return None


def validate_answer(rb: Rulebook, prep: Prepared, raw: Any) -> tuple[str, str, list[OptionOut]]:
    """Returns (approach, summary, valid options). Raises InvalidAnswer when nothing usable is left."""
    try:
        top = GuideOut.model_validate(raw)
    except ValidationError as exc:
        raise InvalidAnswer(f"schema: {exc.errors()[0]['msg']}") from None
    approach = top.approach if top.approach in {a.key for a in rb.approaches.approaches} else prep.approach
    valid: list[OptionOut] = []
    for raw_opt in top.options[: MAX_OPTIONS]:
        try:
            opt = OptionOut.model_validate(raw_opt)
        except ValidationError:
            continue
        if option_problem(rb, prep, opt) is None:
            valid.append(opt)
    if not valid:
        raise InvalidAnswer("no valid option left")
    return approach, top.summary, valid
