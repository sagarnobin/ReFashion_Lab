"""Build API responses from rows. Read-only: nothing here changes data."""

import math
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Literal

from sqlalchemy import func, or_, true
from sqlmodel import Session, col, select

from app.enums import (
    ChallengeStatus,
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
from app.schemas import (
    ChallengeOut,
    DropOffOut,
    EarningsOut,
    GarmentOut,
    LabListingOut,
    LabPayoutOut,
    ListingOut,
    OrderLineOut,
    OrderOut,
    OverviewOut,
    ProductRow,
    ProfileEntry,
    QCItemOut,
    SaleRow,
    TrailStep,
)
from app.services import projects
from app.services.earnings import member_balance
from app.services.lifecycle import NO_MACHINE_TOOLS, challenge_for_item
from app.services.storage import photo_url
from app.services.swatch import swatch_for

JUST_LISTED = timedelta(hours=24)


def _name(session: Session, user_id: int | None) -> str | None:
    if user_id is None:
        return None
    user = session.get(User, user_id)
    return user.name if user else None


def item_photo_url(g: Garment | None) -> str | None:
    """A finished piece shows its result photo (Route A) when there is one, else the garment photo."""
    if g is None:
        return None
    photos = (g.profile or {}).get("photos", {})
    return photo_url(photos.get("result") or g.photo_path)


def garment_out(g: Garment) -> GarmentOut:
    photos = g.profile.get("photos", {}) if g.profile else {}
    return GarmentOut(
        id=g.id,
        owner_id=g.owner_id,
        type=g.type,
        fabric=g.fabric,
        size=g.size,
        issues=g.issues,
        where=list(g.profile.get("where", [])) if g.profile else [],
        condition=(g.profile or {}).get("condition"),
        damage_size=(g.profile or {}).get("damage_size"),
        description=g.description,
        photo_url=photo_url(g.photo_path),
        closeup_url=photo_url(photos.get("closeup")),
        created_at=g.created_at,
    )


def drop_off_out(session: Session, d: DropOff) -> DropOffOut:
    g = session.get(Garment, d.garment_id)
    assert g is not None
    draft = d.challenge_draft
    challenge_id = (draft or {}).get("challenge_id")
    if challenge_id is None and d.status == DropOffStatus.received:
        item = session.exec(select(Item).where(Item.garment_id == g.id)).first()
        ch = challenge_for_item(session, item.id) if item else None
        challenge_id = ch.id if ch else None
    return DropOffOut(
        code=d.code,
        garment_id=g.id,
        garment_type=g.type,
        route=d.route,
        status=d.status,
        challenge_id=challenge_id,
        challenge_draft=draft,
        donor_name=_name(session, g.owner_id) or "",
        swatch=swatch_for(g),
        expires_at=d.expires_at,
        received_at=d.received_at,
        created_at=d.created_at,
    )


def days_left(expires_at: datetime | None, now: datetime | None = None) -> int | None:
    if expires_at is None:
        return None
    seconds = (as_utc(expires_at) - (now or utcnow())).total_seconds()
    return max(0, math.ceil(seconds / 86400))


def challenge_out(session: Session, ch: Challenge, viewer_id: int | None = None) -> ChallengeOut:
    item = session.get(Item, ch.item_id)
    assert item is not None
    g = session.get(Garment, item.garment_id)
    return ChallengeOut(
        id=ch.id,
        item_id=item.id,  # type: ignore[arg-type]
        garment_id=item.garment_id,
        title=ch.title,
        material=ch.material,
        level=ch.level,
        tools=ch.tools,
        needs_machine=not ch.tools or any(t not in NO_MACHINE_TOOLS for t in ch.tools),
        est_earning_cents=ch.est_earning_cents,
        status=ch.status,
        days_left=days_left(ch.expires_at),
        claimed_by=ch.claimed_by,
        claimed_by_name=_name(session, ch.claimed_by),
        claimed_by_me=viewer_id is not None and ch.claimed_by == viewer_id,
        donor_name=_name(session, item.donor_id),
        item_status=item.status,
        photo_url=photo_url(g.photo_path) if g else None,
        swatch=swatch_for(g),
        created_at=ch.created_at,
    )


def listing_out(session: Session, lst: Listing) -> ListingOut:
    item = session.get(Item, lst.item_id)
    assert item is not None
    g = session.get(Garment, item.garment_id)
    return ListingOut(
        id=lst.id,  # type: ignore[arg-type]
        item_id=item.id,  # type: ignore[arg-type]
        garment_id=item.garment_id,
        title=lst.title,
        category=lst.category,
        price_cents=lst.price_cents,
        made_by="lab" if item.maker_id is None else "maker",
        made_by_label=lst.made_by_label,
        source_text=lst.source_text,
        status=lst.status,
        just_listed=utcnow() - as_utc(lst.listed_at) < JUST_LISTED,
        photo_url=item_photo_url(g),
        swatch=swatch_for(g),
        listed_at=lst.listed_at,
    )


def lab_listing_out(session: Session, lst: Listing) -> LabListingOut:
    base = listing_out(session, lst)
    item = session.get(Item, lst.item_id)
    assert item is not None
    return LabListingOut(
        **base.model_dump(), maker_name=_name(session, item.maker_id), donor_name=_name(session, item.donor_id)
    )


# ---------------------------------------------------------------- My profile


def _route_text(session: Session, item: Item, role: str) -> str:
    ch = challenge_for_item(session, item.id) if item.route == ItemRoute.challenge else None
    if role == "maker":
        if item.route == ItemRoute.challenge and ch:
            return f"Challenge {ch.id} · you are the maker"
        return "Made by you"
    if item.route == ItemRoute.challenge and ch:
        return f"Posted as challenge {ch.id} · you are the donor"
    return "Handed to the Lab · you are the donor"


def _sold_at(session: Session, listing: Listing | None) -> datetime | None:
    if listing is None or listing.status != ListingStatus.sold:
        return None
    return session.exec(
        select(Order.paid_at).join(OrderLine, col(OrderLine.order_id) == col(Order.id)).where(OrderLine.listing_id == listing.id)
    ).first()


def profile_entry(session: Session, user: User, item: Item) -> ProfileEntry:
    role: Literal["maker", "donor"] = "maker" if item.maker_id == user.id else "donor"
    reviews = session.exec(select(QCReview).where(QCReview.item_id == item.id).order_by(col(QCReview.created_at))).all()
    listing = session.exec(
        select(Listing).where(Listing.item_id == item.id).order_by(col(Listing.listed_at).desc())
    ).first()
    reached_check = item.status in (
        ItemStatus.qc_waiting,
        ItemStatus.refine,
        ItemStatus.returned,
        ItemStatus.listed,
        ItemStatus.sold,
    )
    made_at = (reviews[0].created_at if reviews else None) or (listing.listed_at if listing else None) or item.updated_at
    check_at = reviews[-1].created_at if reviews else made_at
    returned = item.status == ItemStatus.returned
    trail = [
        TrailStep(key="started", label="Started", at=item.created_at),
        TrailStep(key="made", label="Made", at=made_at if reached_check else None),
        TrailStep(
            key="check",
            label="Returned with feedback" if returned else "In quality check",
            at=check_at if reached_check else None,
        ),
        TrailStep(key="listed", label="Listed in the marketplace", at=listing.listed_at if listing else None),
        TrailStep(key="sold", label="Sold", at=_sold_at(session, listing)),
    ]
    feedback = None
    if returned:
        back = [r for r in reviews if r.decision == QCDecision.return_]
        feedback = back[-1].feedback if back else None

    guide_step = guide_steps = None
    guide = session.exec(select(Guide).where(Guide.item_id == item.id)).first()
    if guide is not None:
        guide_steps = len(guide.steps)
        done = session.exec(
            select(func.count()).select_from(StepProgress).where(StepProgress.item_id == item.id)
        ).one()
        guide_step = min(int(done) + 1, guide_steps)

    g = session.get(Garment, item.garment_id)
    return ProfileEntry(
        kind="item",
        id=item.id,
        garment_id=item.garment_id,
        title=item.title,
        role=role,
        route=item.route,
        route_text=_route_text(session, item, role),
        status=item.status.value,
        maker_id=item.maker_id,
        donor_id=item.donor_id,
        trail=trail,
        feedback=feedback,
        guide_step=guide_step,
        guide_steps=guide_steps,
        listing_id=listing.id if listing else None,
        price_cents=listing.price_cents if listing else None,
        photo_url=item_photo_url(g),
        swatch=swatch_for(g),
        kept=bool((g.profile or {}).get("kept")) if g else False,
        updated_at=item.updated_at,
    )


def profile_entries(session: Session, user: User, limit: int) -> list[ProfileEntry]:
    items = session.exec(select(Item).where(or_(Item.maker_id == user.id, Item.donor_id == user.id))).all()
    entries = [profile_entry(session, user, i) for i in items]
    waiting = session.exec(
        select(DropOff, Garment)
        .join(Garment, col(Garment.id) == col(DropOff.garment_id))
        .where(Garment.owner_id == user.id, DropOff.status == DropOffStatus.waiting)
    ).all()
    for d, g in waiting:
        draft = d.challenge_draft or {}
        entries.append(
            ProfileEntry(
                kind="drop_off",
                id=None,
                garment_id=g.id,
                code=d.code,
                title=draft.get("title") or g.type,
                role="donor",
                route=ItemRoute.challenge if d.route == "challenge" else ItemRoute.lab,
                route_text=(
                    f"Posted as challenge {draft.get('challenge_id')} · you are the donor"
                    if d.route == "challenge"
                    else "Handed to the Lab · you are the donor"
                ),
                status="drop_off",
                maker_id=None,
                donor_id=user.id,
                trail=[
                    TrailStep(key="started", label="Started", at=d.created_at),
                    TrailStep(key="made", label="Made", at=None),
                    TrailStep(key="check", label="In quality check", at=None),
                    TrailStep(key="listed", label="Listed in the marketplace", at=None),
                    TrailStep(key="sold", label="Sold", at=None),
                ],
                photo_url=photo_url(g.photo_path),
                swatch=swatch_for(g),
                updated_at=d.created_at,
            )
        )
    entries.sort(key=lambda e: as_utc(e.updated_at), reverse=True)
    return entries[:limit]


def earnings(session: Session, user: User) -> EarningsOut:
    bal = member_balance(session, user.id)  # type: ignore[arg-type]
    mine = session.exec(select(LedgerEntry).where(LedgerEntry.user_id == user.id)).all()
    rows: list[SaleRow] = []
    donor_items: set[int] = set()
    for entry in sorted(mine, key=lambda e: as_utc(e.created_at), reverse=True):
        line = session.get(OrderLine, entry.order_line_id)
        assert line is not None
        listing = session.get(Listing, line.listing_id)
        item = session.get(Item, listing.item_id) if listing else None
        if listing is None or item is None:
            continue
        shares = session.exec(select(LedgerEntry).where(LedgerEntry.order_line_id == line.id)).all()
        if entry.share == LedgerShare.donor and item.maker_id != user.id:
            donor_items.add(item.id)  # type: ignore[arg-type]
        order = session.get(Order, line.order_id)
        rows.append(
            SaleRow(
                listing_id=listing.id,  # type: ignore[arg-type]
                piece=listing.title,
                role="donor" if entry.share == LedgerShare.donor else "maker",
                route=item.route,
                sold_for_cents=line.price_cents,
                fee_cents=sum(s.amount_cents for s in shares if s.share == LedgerShare.fee),
                you_cents=entry.amount_cents,
                lab_cents=sum(s.amount_cents for s in shares if s.share == LedgerShare.lab),
                other_cents=sum(
                    s.amount_cents for s in shares if s.user_id is not None and s.id != entry.id
                ),
                sold_at=order.paid_at if order else None,
            )
        )
    waiting = session.exec(
        select(func.count())
        .select_from(Item)
        .where(
            or_(Item.maker_id == user.id, Item.donor_id == user.id),
            col(Item.status).in_([ItemStatus.qc_waiting, ItemStatus.refine, ItemStatus.listed]),
        )
    ).one()
    return EarningsOut(
        ready_cents=bal.ready_cents,
        paid_out_cents=bal.paid_out_cents,
        requested_cents=bal.requested_cents,
        earned_cents=bal.earned_cents,
        waiting_items=int(waiting),
        donor_garments=len(donor_items),
        sales=rows,
    )


def order_out(session: Session, order: Order) -> OrderOut:
    lines = session.exec(select(OrderLine).where(OrderLine.order_id == order.id).order_by(col(OrderLine.id))).all()
    out_lines = []
    for line in lines:
        listing = session.get(Listing, line.listing_id)
        out_lines.append(
            OrderLineOut(listing_id=line.listing_id, title=listing.title if listing else "", price_cents=line.price_cents)
        )
    return OrderOut(
        id=order.id,
        delivery=order.delivery,
        delivery_cents=order.delivery_cents,
        total_cents=order.total_cents,
        paid_at=order.paid_at,
        lines=out_lines,
    )


# ---------------------------------------------------------------- Lab


def qc_item_out(session: Session, item: Item) -> QCItemOut:
    ch = challenge_for_item(session, item.id) if item.route == ItemRoute.challenge else None
    price, category = projects.suggested(item.project_id)
    last_return = session.exec(
        select(QCReview)
        .where(QCReview.item_id == item.id, QCReview.decision == QCDecision.return_)
        .order_by(col(QCReview.created_at).desc())
    ).first()
    route_text = {
        ItemRoute.diy: "Made it yourself",
        ItemRoute.lab: "Made by the Lab",
        ItemRoute.challenge: f"Challenge {ch.id}" if ch else "Challenge",
    }[item.route]
    g = session.get(Garment, item.garment_id)
    return QCItemOut(
        item_id=item.id,  # type: ignore[arg-type]
        garment_id=item.garment_id,
        title=item.title,
        maker_name=_name(session, item.maker_id) or "the Lab",
        route=item.route,
        route_text=route_text,
        status=item.status,
        project_id=item.project_id,
        suggested_price_cents=price,
        suggested_category=category,
        challenge_id=ch.id if ch else None,
        photo_url=item_photo_url(g),
        swatch=swatch_for(g),
        last_feedback=last_return.feedback if last_return else None,
        submitted_at=item.updated_at,
    )


def lab_payout_out(session: Session, p: Payout) -> LabPayoutOut:
    return LabPayoutOut(
        id=p.id,  # type: ignore[arg-type]
        user_id=p.user_id,
        amount_cents=p.amount_cents,
        status=p.status,
        created_at=p.created_at,
        user_name=_name(session, p.user_id) or "",
    )


def period_start(period: str, now: datetime | None = None) -> datetime | None:
    now = now or utcnow()
    if period == "today":
        return now.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "week":
        return now - timedelta(days=7)
    return None


def overview(session: Session, period: Literal["today", "week", "all"]) -> OverviewOut:
    start = period_start(period)

    def in_period(column):  # type: ignore[no-untyped-def]
        return column >= start if start is not None else true()

    lines = session.exec(
        select(OrderLine, Order)
        .join(Order, col(Order.id) == col(OrderLine.order_id))
        .where(in_period(col(Order.paid_at)))
    ).all()
    line_ids = [line.id for line, _ in lines]
    shares = session.exec(select(LedgerEntry).where(col(LedgerEntry.order_line_id).in_(line_ids))).all() if line_ids else []
    by_line: dict[int, list[LedgerEntry]] = defaultdict(list)
    for s in shares:
        by_line[s.order_line_id].append(s)

    products: dict[str, dict] = {}
    for line, _ in lines:
        listing = session.get(Listing, line.listing_id)
        item = session.get(Item, listing.item_id) if listing else None
        if listing is None or item is None:
            continue
        row = products.setdefault(listing.title, {"sold": 0, "revenue": 0, "lab": 0, "makers": set(), "lab_made": False})
        row["sold"] += 1
        row["revenue"] += line.price_cents
        row["lab"] += sum(s.amount_cents for s in by_line[line.id] if s.share == LedgerShare.lab)  # type: ignore[index]
        if item.maker_id is None:
            row["lab_made"] = True
        else:
            row["makers"].add(_name(session, item.maker_id))

    def made_by(row: dict) -> str:
        makers = sorted(m for m in row["makers"] if m)
        if row["lab_made"] and makers:
            return "Lab and makers"
        if row["lab_made"]:
            return "Lab"
        return makers[0] if len(makers) == 1 else "Makers"

    member_shares = session.exec(
        select(func.coalesce(func.sum(LedgerEntry.amount_cents), 0)).where(col(LedgerEntry.user_id).is_not(None))
    ).one()
    paid_out = session.exec(
        select(func.coalesce(func.sum(Payout.amount_cents), 0)).where(Payout.status == PayoutStatus.paid)
    ).one()
    requests = session.exec(
        select(func.count()).select_from(Payout).where(Payout.status == PayoutStatus.requested)
    ).one()
    received = session.exec(
        select(func.count())
        .select_from(DropOff)
        .where(DropOff.status == DropOffStatus.received, in_period(col(DropOff.received_at)))
    ).one()

    def count(model, *where) -> int:  # type: ignore[no-untyped-def]
        return int(session.exec(select(func.count()).select_from(model).where(*where)).one())

    pipeline = {
        "drop_offs_waiting": count(DropOff, DropOff.status == DropOffStatus.waiting),
        # Items someone is actually making: the Lab's own, or a claimed / DIY piece.
        "being_made": count(
            Item,
            Item.status == ItemStatus.making,
            or_(Item.route != ItemRoute.challenge, col(Item.maker_id).is_not(None)),
        ),
        "open_challenges": count(Challenge, Challenge.status == ChallengeStatus.open),
        "waiting_qc": count(Item, Item.status == ItemStatus.qc_waiting),
        "listed": count(Listing, Listing.status == ListingStatus.live),
        "sold": len(lines),
    }
    return OverviewOut(
        period=period,
        sales_cents=sum(line.price_cents for line, _ in lines),
        orders=len({order.id for _, order in lines}),
        lab_share_cents=sum(s.amount_cents for s in shares if s.share == LedgerShare.lab),
        fee_cents=sum(s.amount_cents for s in shares if s.share == LedgerShare.fee),
        owed_to_members_cents=int(member_shares) - int(paid_out),
        payout_requests=int(requests),
        garments_received=int(received),
        pipeline=pipeline,
        products=[
            ProductRow(title=t, made_by=made_by(r), sold=r["sold"], revenue_cents=r["revenue"], lab_cents=r["lab"])
            for t, r in sorted(products.items(), key=lambda kv: (-kv[1]["revenue"], kv[0]))
        ],
    )
