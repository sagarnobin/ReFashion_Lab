"""Route A items: freeze a chosen guide option, track steps, result photo, finish (sell or keep)."""

from typing import Any

from fastapi import HTTPException, status
from sqlmodel import Session, col, select

from app.enums import GuideLabel, ItemRoute, ItemStatus
from app.guide.enrich import LABEL_TEXT
from app.models import Garment, Guide, Item, Scan, StepProgress, User, utcnow
from app.schemas import GuideStateOut, GuideStepOut
from app.services.lifecycle import conflict, unprocessable
from app.services.storage import photo_url


def _not_found(what: str) -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, f"{what} not found")


def start_guide(session: Session, user: User, garment: Garment, scan_id: int | None, option_index: int | None) -> int:
    """The option comes from the server's own log of this garment's guide request, never from the client."""
    if scan_id is None or option_index is None:
        raise unprocessable("Pick one of your guide options first")
    scan = session.get(Scan, scan_id)
    if scan is None or scan.garment_id != garment.id:
        raise _not_found("Guide options")
    options: list[dict[str, Any]] = (scan.result or {}).get("options") or []
    if not 0 <= option_index < len(options):
        raise unprocessable("That option isn't in your guide")
    opt = options[option_index]
    item = Item(
        garment_id=garment.id,
        project_id=None if opt["project_id"] == "custom" else opt["project_id"],
        title=opt["title"],
        route=ItemRoute.diy,
        maker_id=user.id,
        donor_id=user.id,
        status=ItemStatus.making,
    )
    session.add(item)
    session.flush()
    session.add(
        Guide(
            item_id=item.id,  # type: ignore[arg-type]
            title=opt["title"],
            steps=opt["steps"],
            label=GuideLabel(opt["label"]),
            rulebook_version=(scan.result or {}).get("rulebook_version", "v1"),
        )
    )
    session.commit()
    return item.id  # type: ignore[return-value]


def guide_of(session: Session, item: Item) -> Guide:
    guide = session.exec(select(Guide).where(Guide.item_id == item.id)).first()
    if guide is None:
        raise _not_found("Guide")
    return guide


def done_steps(session: Session, item: Item) -> list[int]:
    rows = session.exec(select(StepProgress.step_no).where(StepProgress.item_id == item.id)).all()
    return sorted(set(rows))


def state(session: Session, item: Item) -> GuideStateOut:
    guide = guide_of(session, item)
    garment = session.get(Garment, item.garment_id)
    profile = (garment.profile if garment else None) or {}
    done = done_steps(session, item)
    total = len(guide.steps)
    current = next((n for n in range(1, total + 1) if n not in done), total + 1)
    result_path = profile.get("photos", {}).get("result")
    return GuideStateOut(
        item_id=item.id,  # type: ignore[arg-type]
        garment_id=item.garment_id,
        title=guide.title,
        label=guide.label.value,  # type: ignore[arg-type]
        label_text=LABEL_TEXT[guide.label.value],  # type: ignore[index]
        rulebook_version=guide.rulebook_version,
        status=item.status,
        steps=[GuideStepOut(**s) for s in guide.steps],
        done=done,
        current=current,
        finished=current > total,
        kept=bool(profile.get("kept")),
        result_photo_url=photo_url(result_path) if result_path else None,
    )


def _maker_working(user: User, item: Item) -> None:
    if item.maker_id != user.id:
        raise conflict("Only the maker can work through these steps")
    if item.status not in (ItemStatus.making, ItemStatus.returned):
        raise conflict("This piece is already with the Lab")


def set_step(session: Session, user: User, item: Item, step_no: int, done: bool) -> GuideStateOut:
    _maker_working(user, item)
    guide = guide_of(session, item)
    if not 1 <= step_no <= len(guide.steps):
        raise _not_found("Step")
    existing = session.exec(
        select(StepProgress).where(StepProgress.item_id == item.id, StepProgress.step_no == step_no)
    ).all()
    if done and not existing:
        session.add(StepProgress(item_id=item.id, step_no=step_no))  # type: ignore[arg-type]
    if not done:
        for row in existing:
            session.delete(row)
    item.updated_at = utcnow()
    session.add(item)
    session.commit()
    return state(session, item)


def update_profile(session: Session, garment: Garment, **changes: Any) -> None:
    """JSON columns only notice a new value, so always assign a fresh dict."""
    garment.profile = {**(garment.profile or {}), **changes}
    session.add(garment)


def keep(session: Session, user: User, item: Item) -> None:
    _maker_working(user, item)
    garment = session.get(Garment, item.garment_id)
    assert garment is not None
    update_profile(session, garment, kept=True)
    item.updated_at = utcnow()
    session.add(item)
    session.commit()


def remembered_answers(session: Session, user: User) -> dict[str, Any] | None:
    """Route A answers are remembered per member: the latest garment that has them."""
    rows = session.exec(
        select(Garment).where(Garment.owner_id == user.id).order_by(col(Garment.created_at).desc())
    ).all()
    for g in rows:
        answers = (g.profile or {}).get("route_a")
        if answers:
            return answers
    return None
