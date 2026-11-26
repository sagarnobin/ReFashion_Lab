"""Route A endpoints: guide options for a garment, then the item's guided steps. Member-only, owner-scoped."""

import logging
import time
from typing import Annotated

import httpx
from fastapi import APIRouter, File, HTTPException, UploadFile, status

from app.deps import MemberUser, NoPrice, SessionDep
from app.guide.pipeline import guide_options
from app.guide.profile import RouteAAnswers
from app.models import Garment
from app.routers.me import get_owned_item
from app.schemas import FinishIn, GuideOptionsOut, GuideStateOut, ProfileEntry, RouteAAnswersOut
from app.services import guides
from app.services.lifecycle import submit_item
from app.services.photos import read_photo
from app.services.storage import StorageError, get_store
from app.views import profile_entry

log = logging.getLogger("refashion.guide")
router = APIRouter(tags=["route A"])

# Model calls cost free-tier quota: one per garment every few seconds. Cache hits are not throttled.
THROTTLE_S = 5.0
_last_model_call: dict[str, float] = {}


def _owned_garment(session: SessionDep, user: MemberUser, garment_id: str) -> Garment:
    garment = session.get(Garment, garment_id)
    if garment is None or garment.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Garment not found")
    return garment


@router.get("/api/me/route-a-answers", response_model=RouteAAnswersOut | None)
def my_route_a_answers(user: MemberUser, session: SessionDep):  # type: ignore[no-untyped-def]
    """The member's last Route A answers (goal, tools, skill, time), or null the first time."""
    return guides.remembered_answers(session, user)


@router.post("/api/garments/{garment_id}/guide-options", response_model=GuideOptionsOut, dependencies=[NoPrice])
def garment_guide_options(
    garment_id: str, body: RouteAAnswers, user: MemberUser, session: SessionDep
) -> GuideOptionsOut:
    """One guide request: the rulebook slice plus at most one model call per model in the chain."""
    garment = _owned_garment(session, user, garment_id)
    guides.update_profile(session, garment, route_a=body.model_dump())
    session.commit()

    def throttle() -> None:
        now = time.monotonic()
        if now - _last_model_call.get(garment.id, -THROTTLE_S) < THROTTLE_S:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "One moment: your guide is still being written")
        _last_model_call[garment.id] = now

    res = guide_options(session, garment, body, before_models=throttle)
    return GuideOptionsOut(
        scan_id=res.scan_id, source=res.source, model=res.model, latency_ms=res.latency_ms, **res.result  # type: ignore[arg-type]
    )


@router.get("/api/items/{item_id}/guide", response_model=GuideStateOut)
def item_guide(item_id: int, user: MemberUser, session: SessionDep) -> GuideStateOut:
    return guides.state(session, get_owned_item(session, user, item_id))


@router.post("/api/items/{item_id}/steps/{step_no}/done", response_model=GuideStateOut, dependencies=[NoPrice])
def step_done(item_id: int, step_no: int, user: MemberUser, session: SessionDep) -> GuideStateOut:
    return guides.set_step(session, user, get_owned_item(session, user, item_id), step_no, True)


@router.delete("/api/items/{item_id}/steps/{step_no}/done", response_model=GuideStateOut)
def step_undo(item_id: int, step_no: int, user: MemberUser, session: SessionDep) -> GuideStateOut:
    return guides.set_step(session, user, get_owned_item(session, user, item_id), step_no, False)


@router.post("/api/items/{item_id}/result-photo", response_model=GuideStateOut, dependencies=[NoPrice])
async def result_photo(
    item_id: int,
    user: MemberUser,
    session: SessionDep,
    photo: Annotated[UploadFile, File(description="The finished piece (JPEG, PNG or WebP, ≤ 5 MB)")],
) -> GuideStateOut:
    """Optional photo of the finished piece; QC and the listing show it instead of the garment photo."""
    item = get_owned_item(session, user, item_id)
    if item.maker_id != user.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only the maker can add the result photo")
    data, ctype, ext = await read_photo(photo, "photo")
    garment = session.get(Garment, item.garment_id)
    assert garment is not None
    path = f"garments/{garment.id}/result.{ext}"
    try:
        get_store().put(path, data, ctype)
    except (StorageError, httpx.HTTPError) as exc:
        log.warning("Result photo upload failed: %s", exc)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Photo storage is not answering. Try again") from None
    photos = {**(garment.profile or {}).get("photos", {}), "result": path}
    guides.update_profile(session, garment, photos=photos)
    session.commit()
    return guides.state(session, item)


@router.post("/api/items/{item_id}/finish", response_model=ProfileEntry, dependencies=[NoPrice])
def finish(item_id: int, body: FinishIn, user: MemberUser, session: SessionDep) -> ProfileEntry:
    """Send to the Lab to sell (every step must be done) or keep it."""
    item = get_owned_item(session, user, item_id)
    guides.guide_of(session, item)  # only for pieces with a guide
    if body.choice == "sell":
        garment = session.get(Garment, item.garment_id)
        if garment is not None and (garment.profile or {}).get("kept"):
            guides.update_profile(session, garment, kept=False)
        item = submit_item(session, user, item)
    else:
        guides.keep(session, user, item)
    session.refresh(item)
    return profile_entry(session, user, item)
