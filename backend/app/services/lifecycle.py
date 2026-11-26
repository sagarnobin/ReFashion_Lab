"""State rules for items, challenges, listings, orders and drop-offs — the only place statuses change.

Every function checks the current status first and raises 409 with a message the UI can show.
Callers commit nothing themselves: these functions commit on success.
"""

from datetime import datetime, timedelta
from typing import Literal

from fastapi import HTTPException, status
from sqlmodel import Session, col, select

from app.enums import (
    ChallengeStatus,
    Delivery,
    DropOffStatus,
    ItemRoute,
    ItemStatus,
    LedgerShare,
    ListingStatus,
    PayoutStatus,
    QCDecision,
)
from app.models import (
    Challenge,
    DropOff,
    Garment,
    Guide,
    Item,
    LedgerEntry,
    Listing,
    Order,
    OrderLine,
    Payout,
    QCReview,
    StepProgress,
    User,
    as_utc,
    utcnow,
)
from app.services import projects
from app.services.ids import next_challenge_id, next_order_id, with_retry
from app.services.splits import split_sale

CLAIM_DAYS = 14
EXTEND_DAYS = 7
DROP_OFF_VALID_DAYS = 7
POST_DELIVERY_CENTS = 490
QC_CHECKS = ("seams", "threads", "matches_guide", "clean_safe")
NO_MACHINE_TOOLS = {"Needle and thread", "Scissors only", "Crochet hook"}

SOURCE_TEXT = {
    "Jeans": "a pair of jeans",
    "Trousers": "a pair of trousers",
    "T-shirt": "a T-shirt",
    "Shirt": "a shirt",
    "Flannel shirt": "a flannel shirt",
    "Sweater": "a wool sweater",
    "Sweater / knit": "a sweater",
    "Jacket": "a jacket",
    "Dress or skirt": "a dress",
    "Dress / skirt": "a dress",
}


def conflict(detail: str) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, detail)


def not_found(what: str) -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, f"{what} not found")


def unprocessable(detail: str) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail)


def made_by_label(session: Session, item: Item) -> str:
    if item.maker_id is None:
        return "Made by the Lab"
    maker = session.get(User, item.maker_id)
    return f"Made by {maker.name}" if maker else "Made by a maker"


def source_text(garment: Garment) -> str:
    return SOURCE_TEXT.get(garment.type, garment.type.lower())


def _touch(item: Item, new_status: ItemStatus | None = None) -> None:
    if new_status is not None:
        item.status = new_status
    item.updated_at = utcnow()


def challenge_for_item(session: Session, item_id: int | None) -> Challenge | None:
    return session.exec(select(Challenge).where(Challenge.item_id == item_id)).first()


# ---------------------------------------------------------------- items / QC


def submit_item(session: Session, user: User, item: Item) -> Item:
    if item.maker_id != user.id:
        raise conflict("Only the maker can send this piece for checking")
    if item.status not in (ItemStatus.making, ItemStatus.returned):
        raise conflict("This piece is already with the Lab")
    guide = session.exec(select(Guide).where(Guide.item_id == item.id)).first()
    if guide is not None:
        done = len(session.exec(select(StepProgress).where(StepProgress.item_id == item.id)).all())
        left = len(guide.steps) - done
        if left > 0:
            raise conflict(f"{left} step{'s' if left > 1 else ''} left in the guide")
    if item.route == ItemRoute.challenge:
        ch = challenge_for_item(session, item.id)
        if ch is None or ch.claimed_by != user.id or ch.status not in (ChallengeStatus.claimed, ChallengeStatus.submitted):
            raise conflict("Your claim on this challenge is no longer active")
        ch.status = ChallengeStatus.submitted
        session.add(ch)
    _touch(item, ItemStatus.qc_waiting)
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


def qc_decide(
    session: Session,
    reviewer: User,
    item: Item,
    checklist: dict[str, bool],
    decision: QCDecision,
    feedback: str,
    price_cents: int | None,
    category: str | None,
) -> Listing | None:
    if item.status not in (ItemStatus.qc_waiting, ItemStatus.refine):
        raise conflict("This piece is not waiting for a quality check")
    missing = [k for k in QC_CHECKS if k not in checklist]
    if missing:
        raise unprocessable(f"Checklist is missing: {', '.join(missing)}")
    feedback = feedback.strip()
    listing: Listing | None = None

    if decision == QCDecision.approve:
        left = sum(1 for k in QC_CHECKS if not checklist[k])
        if left:
            raise unprocessable(f"{left} check{'s' if left > 1 else ''} left before you can approve")
        if price_cents is None:
            # Only the Lab sets prices, and it must do so explicitly (the QC screen pre-fills a suggestion).
            raise unprocessable("Set a price before approving")
        _, default_category = projects.suggested(item.project_id)
        garment = session.get(Garment, item.garment_id)
        assert garment is not None
        listing = Listing(
            item_id=item.id,  # type: ignore[arg-type]
            title=item.title,
            category=category or default_category,
            price_cents=price_cents,
            made_by_label=made_by_label(session, item),
            source_text=source_text(garment),
            status=ListingStatus.live,
        )
        session.add(listing)
        _touch(item, ItemStatus.listed)
    elif decision == QCDecision.return_:
        if len(feedback) < 10:
            raise unprocessable("Tell the maker what to fix (at least 10 characters)")
        _touch(item, ItemStatus.returned)
    else:
        _touch(item, ItemStatus.refine)

    session.add(item)
    session.add(
        QCReview(
            item_id=item.id,  # type: ignore[arg-type]
            reviewer_id=reviewer.id,  # type: ignore[arg-type]
            checklist={k: bool(checklist[k]) for k in QC_CHECKS},
            decision=decision,
            feedback=feedback,
        )
    )
    session.commit()
    if listing is not None:
        session.refresh(listing)
    return listing


# ---------------------------------------------------------------- challenges


def release_expired(session: Session, now: datetime | None = None) -> None:
    """A claim that runs out goes back on the board; an open challenge that runs out expires."""
    now = now or utcnow()
    changed = False
    for ch in session.exec(
        select(Challenge).where(col(Challenge.status).in_([ChallengeStatus.claimed, ChallengeStatus.open]))
    ).all():
        if ch.expires_at is None or as_utc(ch.expires_at) >= now:
            continue
        if ch.status == ChallengeStatus.claimed:
            item = session.get(Item, ch.item_id)
            if item is not None:
                item.maker_id = None
                _touch(item)
                session.add(item)
            ch.status, ch.claimed_by, ch.claimed_at = ChallengeStatus.open, None, None
            ch.expires_at = now + timedelta(days=CLAIM_DAYS)
        else:
            ch.status = ChallengeStatus.expired
        session.add(ch)
        changed = True
    if changed:
        session.commit()


def claim(session: Session, user: User, ch: Challenge) -> Challenge:
    if ch.status != ChallengeStatus.open:
        raise conflict("Someone already claimed this challenge" if ch.status == ChallengeStatus.claimed else "This challenge is not open")
    item = session.get(Item, ch.item_id)
    assert item is not None
    if item.donor_id == user.id:
        raise conflict("You donated this garment, so someone else gets to make it")
    now = utcnow()
    ch.status, ch.claimed_by, ch.claimed_at = ChallengeStatus.claimed, user.id, now
    ch.expires_at = now + timedelta(days=CLAIM_DAYS)
    item.maker_id = user.id
    _touch(item, ItemStatus.making)
    session.add_all([ch, item])
    session.commit()
    session.refresh(ch)
    return ch


def lab_take(session: Session, ch: Challenge) -> Challenge:
    if ch.status not in (ChallengeStatus.open, ChallengeStatus.claimed):
        raise conflict("Only an open or claimed challenge can be taken into the Lab")
    item = session.get(Item, ch.item_id)
    assert item is not None
    # Lab-made from now on, so a sale splits donor 10 / Lab 90.
    item.route, item.maker_id = ItemRoute.lab, None
    _touch(item, ItemStatus.making)
    ch.status, ch.claimed_by, ch.claimed_at = ChallengeStatus.lab, None, None
    session.add_all([ch, item])
    session.commit()
    session.refresh(ch)
    return ch


def withdraw(session: Session, ch: Challenge) -> Challenge:
    if ch.status not in (ChallengeStatus.open, ChallengeStatus.claimed):
        raise conflict("Only an open or claimed challenge can be withdrawn")
    item = session.get(Item, ch.item_id)
    if item is not None:
        item.maker_id = None
        _touch(item, ItemStatus.making)
        session.add(item)
    ch.status, ch.claimed_by, ch.claimed_at = ChallengeStatus.withdrawn, None, None
    session.add(ch)
    session.commit()
    session.refresh(ch)
    return ch


def reopen(session: Session, ch: Challenge) -> Challenge:
    if ch.status not in (ChallengeStatus.withdrawn, ChallengeStatus.expired, ChallengeStatus.lab):
        raise conflict("Only a withdrawn, expired or Lab challenge can go back on the board")
    item = session.get(Item, ch.item_id)
    if item is not None:
        if item.status != ItemStatus.making:
            raise conflict("This piece has already moved on from making")
        item.route, item.maker_id = ItemRoute.challenge, None
        _touch(item)
        session.add(item)
    ch.status, ch.claimed_by, ch.claimed_at = ChallengeStatus.open, None, None
    ch.expires_at = utcnow() + timedelta(days=CLAIM_DAYS)
    session.add(ch)
    session.commit()
    session.refresh(ch)
    return ch


def extend(session: Session, ch: Challenge) -> Challenge:
    if ch.status not in (ChallengeStatus.open, ChallengeStatus.claimed):
        raise conflict("Only an open or claimed challenge can be extended")
    now = utcnow()
    base = max(as_utc(ch.expires_at), now) if ch.expires_at else now
    ch.expires_at = base + timedelta(days=EXTEND_DAYS)
    session.add(ch)
    session.commit()
    session.refresh(ch)
    return ch


def new_challenge(
    session: Session,
    item: Item,
    title: str,
    level: str,
    tools: list[str],
    material: str,
    challenge_id: str | None = None,
) -> Challenge:
    item.route, item.maker_id = ItemRoute.challenge, None
    _touch(item, ItemStatus.making)
    session.add(item)
    session.flush()
    ch = Challenge(
        id=challenge_id or next_challenge_id(session),
        item_id=item.id,  # type: ignore[arg-type]
        title=title,
        material=material,
        level=level,
        tools=tools,
        est_earning_cents=projects.challenge_earning_cents(item.project_id, item.donor_id is not None),
        status=ChallengeStatus.open,
        expires_at=utcnow() + timedelta(days=CLAIM_DAYS),
    )
    session.add(ch)
    return ch


# ---------------------------------------------------------------- drop-offs and Lab intake


LabPurpose = Literal["challenge", "listing"]


def garment_ready_for_lab(session: Session, garment: Garment, purpose: LabPurpose = "challenge") -> Item | None:
    """Can the Lab turn this garment into a challenge (or a Lab-made product)? Raises 409 if not.

    Returns the garment's Lab item when there is one (still being made, never listed), or None when the
    garment was received and has no item yet. A challenge the Lab took into its own bench counts as
    "being made by the Lab": it can become a Lab-made product, but not a second challenge.
    The same rule feeds GET /api/lab/garments/available, so the list and the POST never disagree.
    """
    items = session.exec(select(Item).where(Item.garment_id == garment.id)).all()
    if not items:
        received = session.exec(
            select(DropOff).where(DropOff.garment_id == garment.id, DropOff.status == DropOffStatus.received)
        ).first()
        if received is None:
            raise conflict("This garment hasn't been received at the station")
        return None
    item = items[0]
    if len(items) > 1 or item.route != ItemRoute.lab or item.status != ItemStatus.making:
        raise conflict("This garment is already being used")
    if session.exec(select(Listing).where(Listing.item_id == item.id)).first() is not None:
        raise conflict("This garment is already listed")
    ch = challenge_for_item(session, item.id)
    if ch is not None and not (purpose == "listing" and ch.status == ChallengeStatus.lab):
        raise conflict("This garment is already a challenge")
    return item


def lab_ready_garments(session: Session, purpose: LabPurpose) -> list[tuple[Garment, Item | None]]:
    """Every garment `garment_ready_for_lab` would accept for `purpose`."""
    received = select(DropOff.garment_id).where(DropOff.status == DropOffStatus.received)
    at_lab = select(Item.garment_id).where(Item.route == ItemRoute.lab, Item.status == ItemStatus.making)
    ids = set(session.exec(received).all()) | set(session.exec(at_lab).all())
    out: list[tuple[Garment, Item | None]] = []
    for gid in sorted(ids):
        garment = session.get(Garment, gid)
        if garment is None:
            continue
        try:
            out.append((garment, garment_ready_for_lab(session, garment, purpose)))
        except HTTPException:
            continue
    return out


def donor_for(session: Session, garment: Garment) -> int | None:
    # Batches the Lab collected itself are owned by a staff account and have no donor share.
    owner = session.get(User, garment.owner_id)
    return None if owner is None or owner.role == "lab" else garment.owner_id


def receive_drop_off(
    session: Session,
    staff: User,
    drop: DropOff,
    decision: str,
    title: str | None,
    level: str | None,
    tools: list[str],
    project_id: str | None,
) -> tuple[Item, Challenge | None]:
    if drop.status != DropOffStatus.waiting:
        raise conflict("This drop-off was already received")
    garment = session.get(Garment, drop.garment_id)
    assert garment is not None
    draft = drop.challenge_draft or {}
    project_id = (
        project_id or draft.get("project_id") or projects.CHALLENGE_PROJECT_CHOICES.get(draft.get("project") or "")
    )
    project = projects.project(project_id)
    item = Item(
        garment_id=garment.id,
        project_id=project_id,
        title=title or draft.get("title") or (project.title if project else f"Piece from {source_text(garment)}"),
        route=ItemRoute.lab,
        maker_id=None,
        donor_id=donor_for(session, garment),
        status=ItemStatus.making,
    )
    session.add(item)
    session.flush()

    ch: Challenge | None = None
    if decision == "challenge":
        ch_title = title or draft.get("title")
        ch_level = level or draft.get("level")
        if not ch_title or not ch_level:
            raise unprocessable("A challenge needs a title and a level")
        item.title = ch_title
        ch = new_challenge(
            session,
            item,
            ch_title,
            ch_level,
            tools or list(draft.get("tools") or []),
            draft.get("notes") or garment.description,
            challenge_id=draft.get("challenge_id"),
        )
    drop.status, drop.received_by, drop.received_at = DropOffStatus.received, staff.id, utcnow()
    session.add(drop)
    session.commit()
    session.refresh(item)
    if ch is not None:
        session.refresh(ch)
    return item, ch


# ---------------------------------------------------------------- listings and checkout


def update_listing(
    session: Session, listing: Listing, new_status: ListingStatus | None, price_cents: int | None
) -> Listing:
    """Lab only: hide/show and/or reprice a listing that is still for sale."""
    if listing.status not in (ListingStatus.live, ListingStatus.hidden):
        raise conflict("A sold or removed listing can't be changed")
    if new_status is not None:
        if new_status not in (ListingStatus.live, ListingStatus.hidden):
            raise unprocessable("Status must be live or hidden")
        listing.status = new_status
    if price_cents is not None:
        listing.price_cents = price_cents
    session.add(listing)
    session.commit()
    session.refresh(listing)
    return listing


def remove_listing(session: Session, listing: Listing) -> Listing:
    if listing.status not in (ListingStatus.live, ListingStatus.hidden):
        raise conflict("A sold or removed listing can't be removed")
    listing.status = ListingStatus.removed
    item = session.get(Item, listing.item_id)
    if item is not None:
        # The maker gets the piece back; a Lab-made piece goes back to the Lab bench.
        _touch(item, ItemStatus.returned if item.maker_id else ItemStatus.refine)
        session.add(item)
    session.add(listing)
    session.commit()
    session.refresh(listing)
    return listing


def sell_listings(session: Session, buyer: User, listing_ids: list[int], delivery: Delivery) -> Order:
    def attempt() -> Order:
        listings = session.exec(
            select(Listing).where(col(Listing.id).in_(listing_ids)).with_for_update()
        ).all()
        by_id = {lst.id: lst for lst in listings}
        unavailable = [lid for lid in listing_ids if lid not in by_id or by_id[lid].status != ListingStatus.live]
        if unavailable:
            session.rollback()
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                {"message": "Some pieces are no longer available", "listing_ids": unavailable},
            )
        now = utcnow()
        subtotal = sum(by_id[lid].price_cents for lid in listing_ids)
        delivery_cents = POST_DELIVERY_CENTS if delivery == Delivery.post else 0
        order = Order(
            id=next_order_id(session),
            buyer_id=buyer.id,  # type: ignore[arg-type]
            delivery=delivery,
            delivery_cents=delivery_cents,
            total_cents=subtotal + delivery_cents,
            paid_at=now,  # simulated payment: no gateway
            created_at=now,
        )
        session.add(order)
        session.flush()
        for lid in listing_ids:
            listing = by_id[lid]
            item = session.get(Item, listing.item_id)
            assert item is not None
            line = OrderLine(order_id=order.id, listing_id=lid, price_cents=listing.price_cents)
            session.add(line)
            session.flush()
            owners = {LedgerShare.maker: item.maker_id, LedgerShare.donor: item.donor_id}
            for share, cents in split_sale(listing.price_cents, item.route, item.donor_id is not None).items():
                session.add(
                    LedgerEntry(order_line_id=line.id, user_id=owners.get(share), share=share, amount_cents=cents)  # type: ignore[arg-type]
                )
            listing.status = ListingStatus.sold
            _touch(item, ItemStatus.sold)
            session.add_all([listing, item])
        session.commit()
        session.refresh(order)
        return order

    return with_retry(session, attempt)


# ---------------------------------------------------------------- payouts


def request_payout(session: Session, user: User, ready_cents: int) -> Payout:
    if ready_cents <= 0:
        raise conflict("There is nothing to pay out yet")
    payout = Payout(user_id=user.id, amount_cents=ready_cents, status=PayoutStatus.requested)  # type: ignore[arg-type]
    session.add(payout)
    session.commit()
    session.refresh(payout)
    return payout


def pay_payout(session: Session, payout: Payout) -> Payout:
    if payout.status != PayoutStatus.requested:
        raise conflict("This payout was already paid")
    payout.status = PayoutStatus.paid
    session.add(payout)
    session.commit()
    session.refresh(payout)
    return payout
