"""One guide request: prepare → cache → each model in order → rulebook-only → no match.

Every request is logged in `scans` (the guide-request log), which is also the cache.
"""

import hashlib
import json
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from sqlalchemy import func
from sqlmodel import Session, col, select

from app.config import get_settings
from app.enums import ListingStatus
from app.guide.enrich import enrich_option, label_for, template_option
from app.guide.prepare import Prepared, prepare
from app.guide.profile import RouteAAnswers, build_profile
from app.guide.prompt import SYSTEM_PROMPT, user_message
from app.guide.providers import ProviderError, call_model
from app.guide.schema import RESPONSE_SCHEMA
from app.guide.validate import InvalidAnswer, parse_json, validate_answer
from app.models import Garment, Item, Listing, Scan
from app.rulebook import Rulebook, get_rulebook

log = logging.getLogger("refashion.guide")

# `source` values in scans and responses
MODEL, CACHE, RULEBOOK, NONE = "model", "cache", "rulebook", "none"


@dataclass
class GuideResult:
    scan_id: int
    source: str
    model: str | None
    latency_ms: int
    result: dict[str, Any]


def input_hash(rb: Rulebook, profile: dict[str, Any]) -> str:
    blob = json.dumps({"profile": profile, "rulebook": rb.version}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(blob.encode()).hexdigest()


def live_by_category(session: Session) -> dict[str, int]:
    rows = session.exec(
        select(Listing.category, func.count())
        .where(Listing.status == ListingStatus.live)
        .group_by(Listing.category)  # type: ignore[arg-type]
    ).all()
    return {cat: int(n) for cat, n in rows}


def cached(session: Session, h: str) -> Scan | None:
    """Same profile + rulebook version = the saved answer (only answers that offered something)."""
    return session.exec(
        select(Scan)
        .where(Scan.input_hash == h, col(Scan.source).in_([MODEL, RULEBOOK]))
        .order_by(col(Scan.id).desc())
    ).first()


def _base(rb: Rulebook, prep: Prepared) -> dict[str, Any]:
    fabric = prep.fabric
    return {
        "approach": prep.approach,
        "approach_label": rb.approach_label(prep.approach),
        "reason": prep.reason,
        "profile": prep.profile,
        "fabric_notes": (
            f"{fabric.label.lower()} · {fabric.weight}{', frays' if fabric.frays else ''}{', stretchy' if fabric.stretch else ''}"
            if fabric
            else "fabric not sure"
        ),
        "rulebook_version": rb.version,
        "no_match": None,
    }


def ask_models(rb: Rulebook, prep: Prepared) -> tuple[dict[str, Any], str, int] | None:
    """Try each configured model; the first answer that validates wins. Returns (result, model, ms)."""
    user = user_message(rb, prep)
    for provider, model in get_settings().guide_model_list:
        started = time.perf_counter()
        try:
            raw = parse_json(call_model(provider, model, SYSTEM_PROMPT, user, RESPONSE_SCHEMA))
            approach, summary, options = validate_answer(rb, prep, raw)
        except (ProviderError, InvalidAnswer) as exc:
            log.info("guide model %s:%s skipped: %s", provider, model, exc)
            continue
        ms = int((time.perf_counter() - started) * 1000)
        result = _base(rb, prep) | {
            "approach": approach,
            "approach_label": rb.approach_label(approach),
            "summary": summary,
            "options": [enrich_option(rb, prep, o, label_for(o)) for o in options],
        }
        return result, model, ms
    return None


def guide_options(
    session: Session,
    garment: Garment,
    answers: RouteAAnswers,
    before_models: Callable[[], None] | None = None,
) -> GuideResult:
    """`before_models` runs only when a model call is about to happen (the endpoint throttles there)."""
    rb = get_rulebook()
    profile = build_profile(rb, garment, answers)
    h = input_hash(rb, profile)
    started = time.perf_counter()

    hit = cached(session, h)
    if hit is not None:
        return _log(session, garment, profile, h, CACHE, hit.model, started, hit.result)

    prep = prepare(rb, profile, live_by_category(session))
    if before_models is not None:
        before_models()
    answered = ask_models(rb, prep)
    if answered is not None:
        result, model, _ms = answered
        return _log(session, garment, profile, h, MODEL, model, started, result)

    if prep.shortlist:
        best = prep.shortlist[0]
        result = _base(rb, prep) | {
            # The approach line already shows prep.reason; say what this answer is instead.
            "summary": f"Best match in the rulebook: {best.project.title}. Lab-verified steps, not tailored by AI.",
            "options": [template_option(rb, prep, best)],
        }
        return _log(session, garment, profile, h, RULEBOOK, None, started, result)

    no_match = rb.approaches.no_match
    result = _base(rb, prep) | {
        "summary": no_match["message"],
        "options": [],
        "no_match": {"message": no_match["message"], "offer_routes": no_match["offer_routes"]},
    }
    return _log(session, garment, profile, h, NONE, None, started, result)


def _log(
    session: Session,
    garment: Garment,
    profile: dict[str, Any],
    h: str,
    source: str,
    model: str | None,
    started: float,
    result: dict[str, Any],
) -> GuideResult:
    ms = int((time.perf_counter() - started) * 1000)
    scan = Scan(
        garment_id=garment.id,
        source=source,
        model=model,
        inputs=profile,
        input_hash=h,
        result=result,
        latency_ms=ms,
    )
    session.add(scan)
    session.commit()
    session.refresh(scan)
    return GuideResult(scan_id=scan.id, source=source, model=model, latency_ms=ms, result=result)  # type: ignore[arg-type]


def guide_progress(session: Session, item: Item) -> tuple[int, int] | None:
    """(done, total) for an item's guide, or None without one."""
    from app.models import Guide, StepProgress

    guide = session.exec(select(Guide).where(Guide.item_id == item.id)).first()
    if guide is None:
        return None
    done = session.exec(select(func.count()).select_from(StepProgress).where(StepProgress.item_id == item.id)).one()
    return int(done), len(guide.steps)

