from datetime import timedelta

from fastapi import APIRouter, HTTPException, status
from sqlmodel import select

from app.deps import NoPrice, MemberUser, SessionDep
from app.enums import DropOffRoute, ItemRoute
from app.models import DropOff, Garment, Item, utcnow
from app.routers.me import get_owned_item
from app.schemas import ItemCreateIn, ItemCreateOut, ProfileEntry
from app.services import projects
from app.services.ids import new_drop_off_code, next_challenge_id, with_retry
from app.services.lifecycle import DROP_OFF_VALID_DAYS, conflict, submit_item, unprocessable
from app.services.guides import start_guide
from app.views import drop_off_out, profile_entry

router = APIRouter(prefix="/api/items", tags=["items"])


@router.post("", response_model=ItemCreateOut, status_code=status.HTTP_201_CREATED, dependencies=[NoPrice])
def create_item(body: ItemCreateIn, user: MemberUser, session: SessionDep) -> ItemCreateOut:
    """Route A (make it yourself): the chosen guide option becomes the item's frozen guide.
    Route B (hand it to the Lab) or Route C (post a challenge): both give a drop-off code."""
    garment = session.get(Garment, body.garment_id)
    if garment is None or garment.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Garment not found")
    if session.exec(select(DropOff).where(DropOff.garment_id == garment.id)).first() or session.exec(
        select(Item).where(Item.garment_id == garment.id)
    ).first():
        raise conflict("This garment already has a route")

    if body.route == ItemRoute.diy:
        return ItemCreateOut(item_id=start_guide(session, user, garment, body.scan_id, body.option_index))

    draft = None
    if body.route == ItemRoute.challenge:
        if not body.title or not body.level:
            raise unprocessable("A challenge needs a title and a level")
        project_id = projects.CHALLENGE_PROJECT_CHOICES.get(body.project or "", None)
        draft = {
            "title": body.title,
            "project": body.project or "Maker decides",
            "project_id": project_id,
            "level": body.level,
            "tools": body.tools,
            "notes": body.notes or garment.description,
        }

    def attempt() -> DropOff:
        if draft is not None:
            draft["challenge_id"] = next_challenge_id(session)
        now = utcnow()
        drop = DropOff(
            code=new_drop_off_code(session),
            garment_id=garment.id,
            route=DropOffRoute.challenge if draft is not None else DropOffRoute.lab,
            challenge_draft=dict(draft) if draft is not None else None,
            expires_at=now + timedelta(days=DROP_OFF_VALID_DAYS),
            created_at=now,
        )
        session.add(drop)
        session.commit()
        session.refresh(drop)
        return drop

    return ItemCreateOut(drop_off=drop_off_out(session, with_retry(session, attempt)))


@router.post("/{item_id}/submit", response_model=ProfileEntry, dependencies=[NoPrice])
def submit(item_id: int, user: MemberUser, session: SessionDep) -> ProfileEntry:
    """Send a finished piece (or a fixed returned one) to the Lab's quality check."""
    item = submit_item(session, user, get_owned_item(session, user, item_id))
    return profile_entry(session, user, item)
