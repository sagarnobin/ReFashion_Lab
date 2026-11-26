"""Validator, enrichment and the fallback chain (Flash Lite â†’ Gemma â†’ Groq â†’ rulebook â†’ no match).
Provider HTTP is mocked: tests never call a real model."""

import json
from typing import Any

import httpx
import pytest
from sqlmodel import Session, select

from app.config import get_settings
from app.guide import pipeline
from app.guide.enrich import enrich_option, picture_key
from app.guide.prepare import prepare
from app.guide.profile import RouteAAnswers, usable_area
from app.guide.schema import OptionOut
from app.guide.validate import InvalidAnswer, parse_json, validate_answer
from app.models import Garment, Scan
from app.rulebook import get_rulebook

rb = get_rulebook()
ANSWERS = RouteAAnswers(goal="bag_accessory", tools=["scissors", "needle_thread"], skill="first_time", time="afternoon")


def jeans_profile() -> dict[str, Any]:
    p = {
        "type": "jeans", "fabric": "denim", "size": "adult_lxl", "condition": "damaged", "issues": ["hole_tear"],
        "damage_where": ["knees_lower_legs"], "damage_size": "large", "note": "", "goal": "bag_accessory",
        "tools": ["needle_thread", "scissors"], "skill": "first_time", "time": "afternoon",
    }  # fmt: skip
    p["usable_area"] = usable_area(rb, "adult_lxl", "large")
    return p


PREP = prepare(rb, jeans_profile())


def tote_option(**over: Any) -> dict[str, Any]:
    steps = [s.model_dump() for s in rb.projects["jeans_leg_tote_sewn"].steps]
    steps[1]["text"] = "Draw a chalk line across both legs a finger-width above the knee tear."
    return {
        "project_id": "jeans_leg_tote_sewn", "title": "Jeans-leg tote", "why": "Uses both upper legs above the tear.",
        "level": "beginner", "minutes": 120, "tools": ["scissors", "needle_thread", "pins"], "steps": steps,
    } | over  # fmt: skip


def answer(*options: dict[str, Any], approach: str = "repurpose") -> dict[str, Any]:
    return {"approach": approach, "summary": "Large tear at the knee; plenty of good fabric above it.", "options": list(options)}


# ---------------------------------------------------------------- validator


def test_valid_answer_passes() -> None:
    approach, summary, opts = validate_answer(rb, PREP, answer(tote_option()))
    assert approach == "repurpose" and len(opts) == 1 and opts[0].project_id == "jeans_leg_tote_sewn"


@pytest.mark.parametrize(
    ("bad", "why"),
    [
        ({"project_id": "rocket_ship"}, "not shortlisted"),
        ({"tools": ["scissors", "sewing_machine"]}, "member lacks a machine"),
        ({"tools": ["laser_cutter"]}, "unknown tool"),
        ({"steps": tote_option()["steps"][:2]}, "too few steps"),
        ({"steps": tote_option()["steps"] * 2}, "too many steps"),
        ({"title": "x" * 61}, "title too long"),
        ({"level": "expert"}, "bad level"),
    ],
)
def test_bad_option_is_dropped(bad: dict[str, Any], why: str) -> None:
    _, _, opts = validate_answer(rb, PREP, answer(tote_option(**bad), tote_option(title="Second tote")))
    assert [o.title for o in opts] == ["Second tote"], why


def test_unknown_tag_or_variant_is_dropped() -> None:
    steps = tote_option()["steps"]
    for broken in ({"tag": "glitter"}, {"tag": "cut", "variant": "zigzag"}):
        bad = tote_option(steps=[steps[0] | broken] + steps[1:])
        with pytest.raises(InvalidAnswer, match="no valid option"):
            validate_answer(rb, PREP, answer(bad))


def test_custom_must_transform_not_repair() -> None:
    repair = [
        {"tag": "prepare", "variant": "wash", "title": "Wash", "text": "Wash it.", "done_when": "Clean"},
        {"tag": "stitch_hand", "variant": "running", "title": "Darn", "text": "Darn the hole.", "done_when": "Closed"},
        {"tag": "press", "variant": None, "title": "Press", "text": "Press it.", "done_when": "Flat"},
    ]
    plain = tote_option(project_id="custom", steps=repair)
    with pytest.raises(InvalidAnswer):
        validate_answer(rb, PREP, answer(plain))
    designed = tote_option(project_id="custom", steps=repair[:2] + [repair[2] | {"tag": "decorate", "variant": "sashiko"}])
    assert validate_answer(rb, PREP, answer(designed))[2][0].project_id == "custom"


def test_at_most_three_options_kept() -> None:
    _, _, opts = validate_answer(rb, PREP, answer(*[tote_option(title=f"Tote {i}") for i in range(5)]))
    assert len(opts) == 3


def test_parse_json_accepts_a_fenced_block_only() -> None:
    assert parse_json('```json\n{"a": 1}\n```') == {"a": 1}
    with pytest.raises(InvalidAnswer):
        parse_json("Sure! Here is your guide: {")


# ---------------------------------------------------------------- enrichment


def test_enrich_adds_picture_safety_notes_and_label() -> None:
    opt = OptionOut.model_validate(tote_option())
    out = enrich_option(rb, PREP, opt, "lab_tailored")
    assert out["label_text"] == "Lab method, tailored" and out["category"] == "Bags"
    step2 = out["steps"][1]
    assert step2["picture"] == "mark-line"
    assert step2["safety"] == rb.tags["mark"].safety
    assert step2["tools"] == rb.tags["mark"].tools == ["chalk"]
    assert step2["note"].startswith("Mark both legs a finger-width above the tear")  # notes_if knees
    assert out["steps"][3]["note"].startswith("Denim is thick")  # notes_if fabric=denim
    assert picture_key(rb, "unpick", None) == "unpick"


# ---------------------------------------------------------------- the chain (HTTP mocked)


class FakeHTTP:
    """Answers per model name; records which models were called."""

    def __init__(self, replies: dict[str, Any]) -> None:
        self.replies = replies
        self.calls: list[str] = []

    def __call__(self, url: str, headers: dict[str, str], json: dict[str, Any], timeout: float) -> httpx.Response:
        model = json.get("model") or url.split("/models/")[1].split(":")[0]
        self.calls.append(model)
        reply = self.replies.get(model, 500)
        if isinstance(reply, int):
            return httpx.Response(reply, json={"error": "nope"})
        text = reply if isinstance(reply, str) else __import__("json").dumps(reply)
        if "groq" in url:
            return httpx.Response(200, json={"choices": [{"message": {"content": text}}]})
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": text}]}}]})


@pytest.fixture
def keys(monkeypatch: pytest.MonkeyPatch):  # type: ignore[no-untyped-def]
    s = get_settings()
    monkeypatch.setattr(s, "gemini_api_key", "test-key")
    monkeypatch.setattr(s, "groq_api_key", "test-key")
    return s


def run(session: Session, monkeypatch: pytest.MonkeyPatch, replies: dict[str, Any]) -> tuple[pipeline.GuideResult, FakeHTTP]:
    fake = FakeHTTP(replies)
    monkeypatch.setattr(httpx, "post", fake)
    garment = session.get(Garment, "RF-0157")
    assert garment is not None
    return pipeline.guide_options(session, garment, ANSWERS), fake


def test_flash_lite_answers(session: Session, monkeypatch: pytest.MonkeyPatch, keys) -> None:  # type: ignore[no-untyped-def]
    res, fake = run(session, monkeypatch, {"gemini-3.5-flash-lite": answer(tote_option())})
    assert (res.source, res.model, fake.calls) == ("model", "gemini-3.5-flash-lite", ["gemini-3.5-flash-lite"])
    assert res.result["options"][0]["label"] == "lab_tailored"


def test_quota_hit_moves_to_gemma_then_groq(session: Session, monkeypatch: pytest.MonkeyPatch, keys) -> None:  # type: ignore[no-untyped-def]
    res, fake = run(
        session,
        monkeypatch,
        {"gemini-3.5-flash-lite": 429, "gemma-test": "not json at all", "openai/gpt-oss-120b": answer(tote_option())},
    )
    assert fake.calls == ["gemini-3.5-flash-lite", "gemma-test", "openai/gpt-oss-120b"]
    assert (res.source, res.model) == ("model", "openai/gpt-oss-120b")


def test_all_models_fail_uses_rulebook_template(session: Session, monkeypatch: pytest.MonkeyPatch, keys) -> None:  # type: ignore[no-untyped-def]
    res, fake = run(session, monkeypatch, {})
    assert len(fake.calls) == 3
    assert res.source == "rulebook" and res.model is None
    [opt] = res.result["options"]
    assert opt["label"] == "lab_verified"
    template = rb.projects[opt["project_id"]].steps
    assert [s["text"] for s in opt["steps"]] == [t.text for t in template]  # untailored template text
    assert all(s["safety"] == rb.tags[s["tag"]].safety for s in opt["steps"])


def test_no_keys_skips_models_without_network(session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    res, fake = run(session, monkeypatch, {"gemini-3.5-flash-lite": answer(tote_option())})
    assert fake.calls == [] and res.source == "rulebook"


def test_cache_hit_makes_no_call(session: Session, monkeypatch: pytest.MonkeyPatch, keys) -> None:  # type: ignore[no-untyped-def]
    first, _ = run(session, monkeypatch, {"gemini-3.5-flash-lite": answer(tote_option())})
    second, fake = run(session, monkeypatch, {"gemini-3.5-flash-lite": 500})
    assert fake.calls == []
    assert second.source == "cache" and second.model == "gemini-3.5-flash-lite"
    assert second.result == first.result
    logged = session.exec(select(Scan).where(Scan.garment_id == "RF-0157")).all()
    assert [s.source for s in logged] == ["model", "cache"]
    assert logged[0].input_hash == logged[1].input_hash and logged[0].inputs["fabric"] == "denim"


def test_nothing_fits_and_no_model_gives_no_match(session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    garment = session.get(Garment, "RF-0157")
    assert garment is not None
    garment.type, garment.fabric, garment.size = "Other", "Synthetic", "Kids"
    session.add(garment)
    session.commit()
    monkeypatch.setattr(httpx, "post", FakeHTTP({}))
    res = pipeline.guide_options(
        session, garment, RouteAAnswers(goal="home", tools=["scissors"], skill="first_time", time="under_1h")
    )
    assert res.source == "none" and res.result["options"] == []
    assert res.result["no_match"]["offer_routes"] == ["lab", "challenge"]
    assert json.dumps(res.result).count("No guide for this one yet") >= 1
