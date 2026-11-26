"""Load and check the rulebook JSON files once. A broken file stops startup with the file and key."""

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ValidationError

HERE = Path(__file__).resolve().parent

# The station's basic kit is always available (README "Editing"); member tools are the six in approaches.json.
STATION_KIT = {"pins", "chalk", "tape_measure", "thimble", "seam_ripper", "seam_ripper_or_small_scissors"}


class RulebookError(RuntimeError):
    pass


class Fabric(BaseModel):
    key: str
    label: str
    weight: str
    frays: bool
    stretch: bool
    tips: list[str]
    good_for: list[str]


class Approach(BaseModel):
    key: str
    label: str
    priority: int
    goal: str
    examples: list[str]
    never: str | None = None


class Rule(BaseModel):
    order: int
    when: dict[str, Any]
    approach: str
    reason: str


class Approaches(BaseModel):
    version: str
    principle: str
    approaches: list[Approach]
    profile_fields: dict[str, list[str]]
    derived: dict[str, Any]
    rules: list[Rule]
    shortlist: dict[str, Any]
    no_match: dict[str, Any]


class Tag(BaseModel):
    tag: str
    variants: list[str]
    tools: list[str]
    safety: str
    picture: dict[str, str]


class TemplateStep(BaseModel):
    tag: str
    variant: str | None = None
    title: str
    text: str
    done_when: str


class NoteIf(BaseModel):
    when: dict[str, str]
    step: int
    note: str


class Fits(BaseModel):
    types: list[str]
    fabrics: list[str]
    min_area: Literal["small", "medium", "large"]
    needs_intact: list[str] = []
    needs_issue: list[str] | None = None


class Project(BaseModel):
    key: str
    title: str
    approach: str
    category: str
    price_eur: list[float]
    level: int
    minutes: int
    tools: list[str]
    by_hand: bool
    fits: Fits
    result: str
    steps: list[TemplateStep]
    notes_if: list[NoteIf] = []

    @property
    def suggested_price_cents(self) -> int:
        lo, hi = self.price_eur[0], self.price_eur[-1]
        return int(round((lo + hi) / 2 * 100))


class SampleCase(BaseModel):
    id: str
    profile: dict[str, Any]
    approach: str
    choice: str | None
    why: str
    tailored_steps: list[dict[str, Any]] = []
    expected: str | None = None


@dataclass(frozen=True)
class Rulebook:
    version: str
    approaches: Approaches
    fabrics: dict[str, Fabric]
    tags: dict[str, Tag]
    projects: dict[str, Project]
    cases: list[SampleCase]
    prompt_md: str

    @property
    def member_tools(self) -> list[str]:
        return self.approaches.profile_fields["tools"]

    def approach_label(self, key: str) -> str:
        return next((a.label for a in self.approaches.approaches if a.key == key), key)


def _read(name: str, folder: Path) -> dict[str, Any]:
    try:
        return json.loads((folder / name).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise RulebookError(f"{name}: {exc}") from None


def _parse(model: type[BaseModel], data: Any, where: str) -> Any:
    try:
        return model.model_validate(data)
    except ValidationError as exc:
        first = exc.errors()[0]
        loc = ".".join(str(p) for p in first["loc"])
        raise RulebookError(f"{where}: {loc}: {first['msg']}") from None


def load_rulebook(folder: Path = HERE) -> Rulebook:
    raw = {n: _read(n, folder) for n in ("approaches.json", "fabrics.json", "tags.json", "projects.json", "sample_cases.json")}
    versions = {n: d.get("version") for n, d in raw.items()}
    version = versions["approaches.json"]
    for name, v in versions.items():
        if v != version:
            raise RulebookError(f"{name}: version {v!r} differs from approaches.json {version!r}")

    approaches: Approaches = _parse(Approaches, raw["approaches.json"], "approaches.json")
    fields = approaches.profile_fields
    approach_keys = {a.key for a in approaches.approaches}

    fabrics = {}
    for i, f in enumerate(raw["fabrics.json"].get("fabrics", [])):
        fab: Fabric = _parse(Fabric, f, f"fabrics.json: fabrics[{i}]")
        fabrics[fab.key] = fab

    tags = {}
    for i, t in enumerate(raw["tags.json"].get("tags", [])):
        tag: Tag = _parse(Tag, t, f"tags.json: tags[{i}]")
        tags[tag.tag] = tag

    allowed_tools = set(fields["tools"]) | STATION_KIT
    projects = {}
    for i, p in enumerate(raw["projects.json"].get("projects", [])):
        proj: Project = _parse(Project, p, f"projects.json: projects[{i}]")
        where = f"projects.json: {proj.key}"
        if proj.approach not in approach_keys:
            raise RulebookError(f"{where}: unknown approach {proj.approach!r}")
        for t in proj.tools:
            if t not in allowed_tools:
                raise RulebookError(f"{where}: tool {t!r} is not a member tool or station kit")
        for t in proj.fits.types:
            if t != "any" and t not in fields["type"]:
                raise RulebookError(f"{where}: fits.types has unknown {t!r}")
        for f in proj.fits.fabrics:
            if f != "any" and f not in fields["fabric"]:
                raise RulebookError(f"{where}: fits.fabrics has unknown {f!r}")
        for w in proj.fits.needs_intact:
            if w not in fields["damage_where"]:
                raise RulebookError(f"{where}: fits.needs_intact has unknown {w!r}")
        for n, step in enumerate(proj.steps, start=1):
            tag_def = tags.get(step.tag)
            if tag_def is None:
                raise RulebookError(f"{where}: step {n} uses unknown tag {step.tag!r}")
            if step.variant is not None and step.variant not in tag_def.variants:
                raise RulebookError(f"{where}: step {n} uses unknown variant {step.tag}/{step.variant}")
        for note in proj.notes_if:
            if not 1 <= note.step <= len(proj.steps):
                raise RulebookError(f"{where}: notes_if points at missing step {note.step}")
        if not 3 <= len(proj.steps) <= 10:
            raise RulebookError(f"{where}: needs 3-10 steps, has {len(proj.steps)}")
        projects[proj.key] = proj

    cases = []
    for i, c in enumerate(raw["sample_cases.json"].get("cases", [])):
        case: SampleCase = _parse(SampleCase, c, f"sample_cases.json: cases[{i}]")
        if case.choice is not None and case.choice not in projects:
            raise RulebookError(f"sample_cases.json: {case.id}: unknown project {case.choice!r}")
        cases.append(case)

    try:
        prompt_md = (folder / "prompt.md").read_text(encoding="utf-8")
    except OSError as exc:
        raise RulebookError(f"prompt.md: {exc}") from None

    return Rulebook(
        version=version,
        approaches=approaches,
        fabrics=fabrics,
        tags=tags,
        projects=projects,
        cases=cases,
        prompt_md=prompt_md,
    )


@lru_cache
def get_rulebook() -> Rulebook:
    return load_rulebook()
