"""Turn the Home intake (stored as display labels) plus the Route A answers into the rulebook's profile values."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models import Garment
from app.rulebook import Rulebook

TYPE = {
    "jeans": "jeans",
    "trousers": "trousers",
    "t-shirt": "tshirt",
    "shirt": "shirt",
    "flannel shirt": "shirt",
    "sweater / knit": "sweater",
    "sweater": "sweater",
    "jacket": "jacket",
    "dress / skirt": "dress_skirt",
    "dress or skirt": "dress_skirt",
    "towel, bedding or curtain": "flat_piece",
    "towel or bedding": "flat_piece",
    "bedding, curtain or fabric piece": "flat_piece",
    "other": "other",
}
FABRIC = {
    "denim": "denim",
    "cotton jersey": "cotton_jersey",
    "woven cotton": "woven_cotton",
    "flannel": "flannel",
    "wool / knit": "wool_knit",
    "corduroy": "corduroy",
    "linen": "linen",
    "synthetic": "synthetic",
    "not sure": "unknown",
}
SIZE = {
    "kids": "kids",
    "adult s–m": "adult_sm",
    "adult s-m": "adult_sm",
    "adult l–xl": "adult_lxl",
    "adult l-xl": "adult_lxl",
    "large flat piece": "large_flat",
}
CONDITION = {"like new": "like_new", "worn": "worn", "damaged": "damaged"}
ISSUE = {
    "hole or tear": "hole_tear",
    "stain": "stain",
    "faded": "faded",
    "doesn't fit": "doesnt_fit",
    "out of style": "out_of_style",
    "broken zip or button": "broken_fastener",
    "pilled or stretched": "pilled_stretched",
    "nothing, just unused": "nothing",
}
WHERE = {
    "knees / lower legs": "knees_lower_legs",
    "seat": "seat",
    "sleeves / elbows": "sleeves_elbows",
    "collar": "collar",
    "collar / neck": "collar",
    "body": "body",
    "front / body": "body",
    "hem": "hem",
    "hem / cuffs": "hem",
}
DAMAGE_SIZE = {
    "small (coin)": "small",
    "small": "small",
    "medium (palm)": "medium",
    "medium": "medium",
    "large or torn apart": "large",
    "large": "large",
}

Goal = Literal["home", "bag_accessory", "wear_again", "surprise"]
Tool = Literal["scissors", "needle_thread", "sewing_machine", "iron", "fabric_glue", "safety_pins"]
Skill = Literal["first_time", "some", "confident"]
Time = Literal["under_1h", "afternoon", "weekend"]


class RouteAAnswers(BaseModel):
    """The four Route A questions (tech design, Intake). Values are rulebook keys."""

    model_config = ConfigDict(extra="forbid")
    goal: Goal
    tools: list[Tool] = Field(min_length=1, max_length=6)
    skill: Skill
    time: Time


def _key(table: dict[str, str], label: str | None, default: str | None = None) -> str | None:
    if not label:
        return default
    return table.get(label.strip().lower(), default)


def _size_key(label: str | None, type_key: str) -> str:
    known = _key(SIZE, label)
    if known:
        return known
    # Older free-text sizes ("32", "M", "L") from before the fixed size question.
    if type_key == "flat_piece":
        return "large_flat"
    text = (label or "").strip().upper()
    if text in {"XS", "S", "M"} or (text.isdigit() and int(text) < 32):
        return "adult_sm"
    return "adult_lxl"


def usable_area(rb: Rulebook, size: str, damage_size: str | None) -> str:
    rule = rb.approaches.derived["usable_area"]
    levels: list[str] = rule["levels"]
    level = levels.index(rule["base_by_size"][size])
    if damage_size == "large":
        level = max(0, level - 1)
    return levels[level]


def build_profile(rb: Rulebook, garment: Garment, answers: RouteAAnswers) -> dict[str, Any]:
    extra = garment.profile or {}
    type_key = _key(TYPE, garment.type, "other") or "other"
    issues = [k for k in (_key(ISSUE, i) for i in garment.issues) if k] or ["nothing"]
    damage_where = [k for k in (_key(WHERE, w) for w in extra.get("where", [])) if k]
    damage_size = _key(DAMAGE_SIZE, extra.get("damage_size"))
    has_damage = bool({"hole_tear", "stain"} & set(issues))
    condition = _key(CONDITION, extra.get("condition")) or ("damaged" if has_damage else "worn")
    size = _size_key(garment.size, type_key)
    return {
        "type": type_key,
        "fabric": _key(FABRIC, garment.fabric, "unknown") or "unknown",
        "size": size,
        "usable_area": usable_area(rb, size, damage_size),
        "condition": condition,
        "issues": issues,
        "damage_where": damage_where,
        "damage_size": damage_size,
        "note": garment.description or "",
        "goal": answers.goal,
        "tools": sorted(set(answers.tools)),
        "skill": answers.skill,
        "time": answers.time,
    }
