"""Step 2 of a guide request (code, no AI): approach, fabric notes, shortlist, notes, sample cases, tags.

Pure functions over the profile and the rulebook, so the same garment always gets the same slice.
"""

from dataclasses import dataclass, field
from typing import Any

from app.rulebook import Rulebook
from app.rulebook.loader import Fabric, NoteIf, Project, SampleCase

AREA_LEVELS = ["small", "medium", "large"]


def _matches(when: dict[str, Any], profile: dict[str, Any]) -> bool:
    """A rule / note condition: every key must hold. `x_not_in` excludes; list profile values mean 'contains'."""
    for key, want in when.items():
        if key.endswith("_not_in"):
            if profile.get(key[: -len("_not_in")]) in want:
                return False
            continue
        have = profile.get(key)
        if isinstance(have, list):
            if want not in have:
                return False
        elif have != want:
            return False
    return True


def choose_approach(rb: Rulebook, profile: dict[str, Any]) -> tuple[str, str]:
    for rule in sorted(rb.approaches.rules, key=lambda r: r.order):
        if _matches(rule.when, profile):
            return rule.approach, rule.reason
    return "repurpose", "There is enough good fabric to make a new product."


def passes_hard_filters(rb: Rulebook, project: Project, profile: dict[str, Any]) -> bool:
    fits = project.fits
    if "any" not in fits.types and profile["type"] not in fits.types:
        return False
    if fits.needs_issue and not set(fits.needs_issue) & set(profile["issues"]):
        return False
    if "any" not in fits.fabrics and profile["fabric"] not in fits.fabrics:
        return False
    if AREA_LEVELS.index(profile["usable_area"]) < AREA_LEVELS.index(fits.min_area):
        return False
    if set(profile["damage_where"]) & set(fits.needs_intact):
        return False
    for tool in project.tools:
        if tool in profile["tools"] or (tool == "sewing_machine" and project.by_hand):
            continue
        return False
    skill = rb.approaches.derived["skill_level"][profile["skill"]]
    return project.level <= skill + 1


def score(rb: Rulebook, project: Project, profile: dict[str, Any]) -> int:
    weights = rb.approaches.shortlist["score"]
    cats = rb.approaches.shortlist["goal_to_categories"].get(profile["goal"], [])
    max_minutes = rb.approaches.derived["time_minutes_max"][profile["time"]]
    s = 0
    if project.fits.types and project.fits.types[0] == profile["type"]:
        s += weights["type_is_first_listed"]
    if project.fits.fabrics and project.fits.fabrics[0] == profile["fabric"]:
        s += weights["fabric_is_ideal"]
    if AREA_LEVELS.index(profile["usable_area"]) > AREA_LEVELS.index(project.fits.min_area):
        s += weights["area_has_room_to_spare"]
    if project.minutes <= max_minutes:
        s += weights["fits_time"]
    if project.category in cats:
        s += weights["matches_goal"]
    return s


@dataclass(frozen=True)
class Shortlisted:
    project: Project
    score: int
    notes: list[NoteIf] = field(default_factory=list)


def shortlist(
    rb: Rulebook, profile: dict[str, Any], approach: str, live_by_category: dict[str, int] | None = None
) -> list[Shortlisted]:
    """Up to `max_projects`, primary approach first plus at most `allow_from_other_approaches` others.
    Ties go to the category with the fewest live listings, then the project key (deterministic)."""
    cfg = rb.approaches.shortlist
    live = live_by_category or {}
    fits = [p for p in rb.projects.values() if passes_hard_filters(rb, p, profile)]

    def ranked(projects: list[Project]) -> list[Shortlisted]:
        scored = [Shortlisted(p, score(rb, p, profile), notes_for(p, profile)) for p in projects]
        return sorted(scored, key=lambda s: (-s.score, live.get(s.project.category, 0), s.project.key))

    primary = ranked([p for p in fits if p.approach == approach])
    others = ranked([p for p in fits if p.approach != approach])[: cfg["allow_from_other_approaches"]]
    max_n = cfg["max_projects"]
    keep_primary = max_n - len(others) if others else max_n
    return (primary[:keep_primary] + others)[:max_n]


def notes_for(project: Project, profile: dict[str, Any]) -> list[NoteIf]:
    return [n for n in project.notes_if if _matches(n.when, profile)]


def closest_cases(rb: Rulebook, profile: dict[str, Any], approach: str, n: int = 2) -> list[SampleCase]:
    def closeness(c: SampleCase) -> tuple[int, str]:
        p = c.profile
        s = (4 if c.approach == approach else 0) + (2 if p.get("type") == profile["type"] else 0)
        s += 1 if p.get("fabric") == profile["fabric"] else 0
        return (-s, c.id)

    return sorted(rb.cases, key=closeness)[:n]


@dataclass(frozen=True)
class Prepared:
    profile: dict[str, Any]
    approach: str
    reason: str
    fabric: Fabric | None
    shortlist: list[Shortlisted]
    cases: list[SampleCase]

    @property
    def shortlist_keys(self) -> set[str]:
        return {s.project.key for s in self.shortlist}


def prepare(rb: Rulebook, profile: dict[str, Any], live_by_category: dict[str, int] | None = None) -> Prepared:
    approach, reason = choose_approach(rb, profile)
    return Prepared(
        profile=profile,
        approach=approach,
        reason=reason,
        fabric=rb.fabrics.get(profile["fabric"]),
        shortlist=shortlist(rb, profile, approach, live_by_category),
        cases=closest_cases(rb, profile, approach),
    )
