"""Rulebook v1 loads, its checks catch bad files, and the pure preparation step follows approaches.json."""

import json
import re
import shutil
from dataclasses import replace
from pathlib import Path

import pytest

from app.guide.prepare import choose_approach, passes_hard_filters, prepare, score, shortlist
from app.guide.profile import usable_area
from app.guide.prompt import SYSTEM_PROMPT, user_message
from app.rulebook import RulebookError, get_rulebook
from app.rulebook.loader import HERE, load_rulebook

rb = get_rulebook()


def profile(**over: object) -> dict:
    p = {
        "type": "jeans",
        "fabric": "denim",
        "size": "adult_lxl",
        "condition": "damaged",
        "issues": ["hole_tear"],
        "damage_where": ["knees_lower_legs"],
        "damage_size": "large",
        "note": "",
        "goal": "bag_accessory",
        "tools": ["needle_thread", "scissors"],
        "skill": "first_time",
        "time": "afternoon",
    } | over
    p["usable_area"] = usable_area(rb, p["size"], p["damage_size"])  # type: ignore[arg-type]
    return p


def test_v1_loads() -> None:
    assert rb.version == "v1"
    assert (len(rb.fabrics), len(rb.tags), len(rb.projects), len(rb.cases)) == (9, 18, 17, 9)


def broken_copy(tmp_path: Path, file: str, mutate) -> Path:  # type: ignore[no-untyped-def]
    folder = tmp_path / "rulebook"
    shutil.copytree(HERE, folder, ignore=shutil.ignore_patterns("*.py", "__pycache__"))
    data = json.loads((folder / file).read_text(encoding="utf-8"))
    mutate(data)
    (folder / file).write_text(json.dumps(data), encoding="utf-8")
    return folder


def test_unknown_tag_fails_with_file_and_project(tmp_path: Path) -> None:
    folder = broken_copy(tmp_path, "projects.json", lambda d: d["projects"][0]["steps"][0].update(tag="glitter"))
    with pytest.raises(RulebookError, match=r"projects\.json: jeans_leg_tote_sewn: step 1 uses unknown tag 'glitter'"):
        load_rulebook(folder)


def test_unknown_variant_fails(tmp_path: Path) -> None:
    folder = broken_copy(tmp_path, "projects.json", lambda d: d["projects"][0]["steps"][2].update(variant="zigzag"))
    with pytest.raises(RulebookError, match="unknown variant cut/zigzag"):
        load_rulebook(folder)


def test_version_mismatch_fails(tmp_path: Path) -> None:
    folder = broken_copy(tmp_path, "tags.json", lambda d: d.update(version="v2"))
    with pytest.raises(RulebookError, match=r"tags\.json: version 'v2'"):
        load_rulebook(folder)


def test_usable_area_steps_down_for_large_damage() -> None:
    assert usable_area(rb, "adult_lxl", None) == "large"
    assert usable_area(rb, "adult_lxl", "large") == "medium"
    assert usable_area(rb, "kids", "large") == "small"
    assert usable_area(rb, "large_flat", "small") == "large"


def test_approach_rules_first_match_wins() -> None:
    assert choose_approach(rb, profile())[0] == "repurpose"
    assert choose_approach(rb, profile(goal="wear_again"))[0] == "re_style"
    # Small area beats wanting to wear it again (rule 1 before rule 2).
    assert choose_approach(rb, profile(size="kids", goal="wear_again"))[0] == "reuse_scraps"
    # Wear again doesn't apply to flat pieces.
    assert choose_approach(rb, profile(type="flat_piece", goal="wear_again"))[0] == "repurpose"


def test_hard_filters() -> None:
    tote = rb.projects["jeans_leg_tote_sewn"]
    assert passes_hard_filters(rb, tote, profile())
    assert not passes_hard_filters(rb, tote, profile(type="tshirt"))  # type
    assert not passes_hard_filters(rb, tote, profile(fabric="wool_knit"))  # fabric
    assert not passes_hard_filters(rb, tote, profile(size="kids"))  # area too small
    assert not passes_hard_filters(rb, tote, profile(damage_where=["seat"]))  # needs the seat intact
    assert not passes_hard_filters(rb, tote, profile(tools=["scissors"]))  # needs needle and thread
    apron = rb.projects["denim_work_apron"]  # needs a machine, but has a by-hand version
    assert apron.by_hand and "sewing_machine" in apron.tools
    assert passes_hard_filters(rb, apron, profile(damage_size=None, tools=["scissors"]))
    no_hand = apron.model_copy(update={"by_hand": False})
    assert not passes_hard_filters(rb, no_hand, profile(damage_size=None, tools=["scissors"]))
    # Level at most one above the member's skill.
    level3 = tote.model_copy(update={"level": 3})
    assert not passes_hard_filters(rb, level3, profile(skill="first_time"))
    assert passes_hard_filters(rb, level3, profile(skill="some"))
    sashiko = rb.projects["sashiko_mended_jeans"]  # needs_issue
    assert not passes_hard_filters(rb, sashiko, profile(issues=["doesnt_fit"]))
    assert passes_hard_filters(rb, sashiko, profile(issues=["faded"], damage_size=None))


def test_score_weights() -> None:
    tote = rb.projects["jeans_leg_tote_sewn"]
    # type first listed 30 + fabric ideal 25 + no spare area 0 + fits time 15 + bags for bag_accessory 10
    assert score(rb, tote, profile()) == 80
    assert score(rb, tote, profile(time="under_1h", goal="home")) == 55


def test_shortlist_max_five_with_at_most_one_other_approach() -> None:
    for p in (profile(), profile(goal="wear_again"), profile(type="flat_piece", fabric="linen", size="large_flat")):
        sl = shortlist(rb, p, choose_approach(rb, p)[0])
        approach = choose_approach(rb, p)[0]
        assert len(sl) <= 5
        assert sum(1 for s in sl if s.project.approach != approach) <= 1
        assert [s.score for s in sl if s.project.approach == approach] == sorted(
            [s.score for s in sl if s.project.approach == approach], reverse=True
        )


def test_shortlist_tie_break_prefers_categories_short_in_the_market() -> None:
    tote = rb.projects["jeans_leg_tote_sewn"]
    twins = {
        "twin_bags": tote.model_copy(update={"key": "twin_bags", "category": "Bags"}),
        "twin_home": tote.model_copy(update={"key": "twin_home", "category": "Home"}),
    }
    twin_rb = replace(rb, projects=twins)
    p = profile(goal="surprise")  # both categories match the goal, so the scores are equal
    assert score(twin_rb, twins["twin_bags"], p) == score(twin_rb, twins["twin_home"], p)
    few_bags = [s.project.key for s in shortlist(twin_rb, p, "repurpose", {"Bags": 1, "Home": 7})]
    few_home = [s.project.key for s in shortlist(twin_rb, p, "repurpose", {"Bags": 7, "Home": 1})]
    assert few_bags == ["twin_bags", "twin_home"]
    assert few_home == ["twin_home", "twin_bags"]


@pytest.mark.parametrize("case", rb.cases, ids=lambda c: c.id)
def test_sample_cases_shortlist_their_choice(case) -> None:  # type: ignore[no-untyped-def]
    p = dict(case.profile)
    p.setdefault("damage_where", [])
    p["usable_area"] = usable_area(rb, p["size"], p.get("damage_size"))
    prep = prepare(rb, p)
    assert prep.approach == case.approach
    if case.choice:
        assert case.choice in prep.shortlist_keys
    else:
        assert prep.shortlist == []


def test_system_prompt_matches_prompt_md() -> None:
    block = re.search(r"## System prompt\s*```\n(.*?)\n```", rb.prompt_md, flags=re.DOTALL)
    assert block is not None
    assert SYSTEM_PROMPT == block.group(1)


def test_user_message_has_every_section_in_order() -> None:
    msg = user_message(rb, prepare(rb, profile()))
    heads = ["GARMENT PROFILE", "APPROACH", "FABRIC NOTES", "SHORTLISTED PROJECTS (best first)", "EXAMPLES", "ALLOWED TAGS", "TASK"]
    positions = [msg.index(h) for h in heads]
    assert positions == sorted(positions)
    assert "jeans_leg_tote_sewn" in msg and "case_jeans_knee" in msg
    assert '"stitch_hand"' in msg  # allowed tags
    assert "photo" not in json.dumps(prepare(rb, profile()).profile)  # text-only: no photo in the prompt
