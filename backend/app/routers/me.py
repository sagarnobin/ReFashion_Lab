from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import or_
from sqlmodel import Session, col, select

from app.deps import NoPrice, MemberUser, SessionDep
from app.enums import ChallengeStatus
from app.models import Challenge, DropOff, Garment, Item, Order, User
from app.schemas import ChallengeOut, DropOffOut, EarningsOut, OrderOut, PayoutOut, ProfileEntry
from app.services.earnings import member_balance
from app.services.lifecycle import release_expired, request_payout
from app.views import challenge_out, drop_off_out, earnings, order_out, profile_entries, profile_entry

router = APIRouter(prefix="/api/me", tags=["me"])


def owned_items_query(user: User):  # type: ignore[no-untyped-def]
    """Items the member made or donated. Every member query starts from this filter."""
    return select(Item).where(or_(Item.maker_id == user.id, Item.donor_id == user.id))


def get_owned_item(session: Session, user: User, item_id: int) -> Item:
    """Another member's item → 404, so we don't reveal that it exists."""
    item = session.exec(owned_items_query(user).where(Item.id == item_id)).first()
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Item not found")
    return item


@router.get("/items", response_model=list[ProfileEntry])
def my_items(
    user: MemberUser, session: SessionDep, limit: Annotated[int, Query(ge=1, le=100)] = 50
) -> list[ProfileEntry]:
    """My profile and Home: items I make or donated, plus garments still waiting at drop-off."""
    return profile_entries(session, user, limit)


@router.get("/items/{item_id}", response_model=ProfileEntry)
def my_item(item_id: int, user: MemberUser, session: SessionDep) -> ProfileEntry:
    return profile_entry(session, user, get_owned_item(session, user, item_id))


@router.get("/drop-offs/{code}", response_model=DropOffOut)
def my_drop_off(code: str, user: MemberUser, session: SessionDep) -> DropOffOut:
    drop = session.get(DropOff, code.upper())
    garment = session.get(Garment, drop.garment_id) if drop else None
    if drop is None or garment is None or garment.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Drop-off not found")
    return drop_off_out(session, drop)


@router.get("/claims", response_model=list[ChallengeOut])
def my_claims(user: MemberUser, session: SessionDep) -> list[ChallengeOut]:
    """Challenges I claimed and haven't had approved yet (the board's 'your claim' panel)."""
    release_expired(session)
    rows = session.exec(
        select(Challenge)
        .where(
            Challenge.claimed_by == user.id,
            col(Challenge.status).in_([ChallengeStatus.claimed, ChallengeStatus.submitted]),
        )
        .order_by(col(Challenge.claimed_at).desc())
    ).all()
    return [challenge_out(session, ch, user.id) for ch in rows]


@router.get("/earnings", response_model=EarningsOut)
def my_earnings(user: MemberUser, session: SessionDep) -> EarningsOut:
    return earnings(session, user)


@router.post("/payouts", response_model=PayoutOut, status_code=status.HTTP_201_CREATED, dependencies=[NoPrice])
def my_payout(user: MemberUser, session: SessionDep):  # type: ignore[no-untyped-def]
    """Request the whole ready amount (simulated payout)."""
    return request_payout(session, user, member_balance(session, user.id).ready_cents)  # type: ignore[arg-type]


@router.get("/orders/{order_id}", response_model=OrderOut)
def my_order(order_id: str, user: MemberUser, session: SessionDep) -> OrderOut:
    order = session.get(Order, order_id.upper())
    if order is None or order.buyer_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    return order_out(session, order)
