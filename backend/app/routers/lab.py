from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlmodel import col, select

from app.deps import CurrentUser, SessionDep, require_role
from app.enums import ChallengeStatus, DropOffStatus, ItemRoute, ItemStatus, ListingStatus, PayoutStatus, QCDecision, Role
from app.models import Challenge, DropOff, Garment, Item, Listing, Payout, QCReview, User
from app.schemas import (
    ChallengeOut,
    DropOffOut,
    LabChallengeIn,
    LabListingIn,
    LabListingOut,
    LabPayoutOut,
    ListingPatchIn,
    OverviewOut,
    QCIn,
    QCItemOut,
    QCOut,
    ReceiveIn,
    ReceiveOut,
    ResetOut,
    AvailableGarmentOut,
    QCStatsOut,
)
from app.seed.run import reset_and_seed
from app.services import lifecycle as lc
from app.services.storage import clear_uploads
from app.views import (
    period_start,
    challenge_out,
    drop_off_out,
    lab_listing_out,
    lab_payout_out,
    listing_out,
    overview,
    qc_item_out,
)

# The Lab guard is applied once here, so no /api/lab route can forget it.
router = APIRouter(prefix="/api/lab", tags=["lab"], dependencies=[Depends(require_role(Role.lab))])


def _404(what: str) -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, f"{what} not found")


# ---------------------------------------------------------------- overview and reset


@router.get("/overview", response_model=OverviewOut)
def lab_overview(session: SessionDep, period: Literal["today", "week", "all"] = "week") -> OverviewOut:
    lc.release_expired(session)
    return overview(session, period)


@router.post("/reset", response_model=ResetOut)
def reset_demo(session: SessionDep) -> ResetOut:
    """Restores the synthetic seed and clears uploaded photos. Every session is invalid afterwards:
    the frontend signs out."""
    counts = reset_and_seed(session)
    clear_uploads()
    return ResetOut(counts=counts)


# ---------------------------------------------------------------- drop-offs


@router.get("/drop-offs", response_model=list[DropOffOut])
def lab_drop_offs(
    session: SessionDep, status_: Annotated[DropOffStatus | None, Query(alias="status")] = None
) -> list[DropOffOut]:
    q = select(DropOff)
    if status_:
        q = q.where(DropOff.status == status_)
    rows = session.exec(q.order_by(col(DropOff.status).desc(), col(DropOff.created_at).desc())).all()
    return [drop_off_out(session, d) for d in rows]


@router.post("/drop-offs/{code}/receive", response_model=ReceiveOut)
def receive(code: str, body: ReceiveIn, staff: CurrentUser, session: SessionDep) -> ReceiveOut:
    """The garment is at the desk: the Lab makes it, or posts it as a challenge."""
    drop = session.get(DropOff, code.upper())
    if drop is None:
        raise _404("Drop-off")
    item, ch = lc.receive_drop_off(
        session, staff, drop, body.decision, body.title, body.level, body.tools, body.project_id
    )
    return ReceiveOut(
        drop_off=drop_off_out(session, drop),
        item_id=item.id,  # type: ignore[arg-type]
        challenge=challenge_out(session, ch) if ch else None,
    )


# ---------------------------------------------------------------- quality check


@router.get("/qc", response_model=list[QCItemOut])
def qc_queue(session: SessionDep) -> list[QCItemOut]:
    rows = session.exec(
        select(Item)
        .where(col(Item.status).in_([ItemStatus.qc_waiting, ItemStatus.refine]))
        .order_by(col(Item.updated_at).desc())
    ).all()
    return [qc_item_out(session, i) for i in rows]


@router.post("/qc/{item_id}", response_model=QCOut)
def qc_decision(item_id: int, body: QCIn, staff: CurrentUser, session: SessionDep) -> QCOut:
    """Approve (all 4 checks; creates the listing), return with feedback, or move to the Lab bench."""
    item = session.get(Item, item_id)
    if item is None:
        raise _404("Item")
    listing = lc.qc_decide(
        session, staff, item, body.checklist, body.decision, body.feedback, body.price_cents, body.category
    )
    session.refresh(item)
    return QCOut(item_id=item_id, status=item.status, listing=listing_out(session, listing) if listing else None)


@router.get("/qc/stats", response_model=QCStatsOut)
def qc_stats(session: SessionDep) -> QCStatsOut:
    """Counters for the QC header: waiting now, approved and returned since midnight (UTC)."""
    since = period_start("today")

    def decided(decision: QCDecision) -> int:
        return int(
            session.exec(
                select(func.count())
                .select_from(QCReview)
                .where(QCReview.decision == decision, col(QCReview.created_at) >= since)
            ).one()
        )

    pending = session.exec(select(func.count()).select_from(Item).where(Item.status == ItemStatus.qc_waiting)).one()
    return QCStatsOut(
        pending=int(pending), approved_today=decided(QCDecision.approve), returned_today=decided(QCDecision.return_)
    )


# ---------------------------------------------------------------- garments the Lab can use


@router.get("/garments/available", response_model=list[AvailableGarmentOut])
def available_garments(
    session: SessionDep, for_: Annotated[Literal["challenge", "listing"], Query(alias="for")] = "challenge"
) -> list[AvailableGarmentOut]:
    """Received garments (or Lab-bench pieces) that can become a challenge or a Lab-made product.
    Uses the same rule as POST /challenges and POST /listings."""
    out: list[AvailableGarmentOut] = []
    for garment, item in lc.lab_ready_garments(session, for_):
        drop = session.exec(select(DropOff).where(DropOff.garment_id == garment.id)).first()
        ch = lc.challenge_for_item(session, item.id) if item else None
        code = drop.code if drop else ch.id if ch else garment.id
        donor_id = lc.donor_for(session, garment)
        donor = session.get(User, donor_id).name if donor_id else "Lab batch"  # type: ignore[union-attr]
        out.append(
            AvailableGarmentOut(
                garment_id=garment.id,
                code=code,
                garment_type=garment.type,
                donor_name=donor,
                kind="lab_bench" if item else "received",
                item_title=item.title if item else None,
                label=f"{code} · {garment.type} ({donor})",
            )
        )
    return out


# ---------------------------------------------------------------- challenges


@router.get("/challenges", response_model=list[ChallengeOut])
def lab_challenges(
    session: SessionDep, status_: Annotated[ChallengeStatus | None, Query(alias="status")] = None
) -> list[ChallengeOut]:
    lc.release_expired(session)
    q = select(Challenge)
    if status_:
        q = q.where(Challenge.status == status_)
    return [challenge_out(session, ch) for ch in session.exec(q.order_by(col(Challenge.id).desc())).all()]


@router.post("/challenges", response_model=ChallengeOut, status_code=status.HTTP_201_CREATED)
def lab_new_challenge(body: LabChallengeIn, session: SessionDep) -> ChallengeOut:
    """Post a received garment (or the Lab's own batch) on the board."""
    garment = session.get(Garment, body.garment_id)
    if garment is None:
        raise _404("Garment")
    item = lc.garment_ready_for_lab(session, garment)
    if item is None:
        item = Item(
            garment_id=garment.id,
            project_id=body.project_id,
            title=body.title,
            route=ItemRoute.challenge,
            donor_id=lc.donor_for(session, garment),
        )
        session.add(item)
        session.flush()
    elif body.project_id:
        item.project_id = body.project_id
    item.title = body.title
    ch = lc.new_challenge(session, item, body.title, body.level, body.tools, body.material or garment.description)
    session.commit()
    session.refresh(ch)
    return challenge_out(session, ch)


def _challenge(session: SessionDep, challenge_id: str) -> Challenge:
    ch = session.get(Challenge, challenge_id.upper())
    if ch is None:
        raise _404("Challenge")
    return ch


@router.post("/challenges/{challenge_id}/take", response_model=ChallengeOut)
def take(challenge_id: str, session: SessionDep) -> ChallengeOut:
    """The Lab makes it itself; it leaves the public board."""
    return challenge_out(session, lc.lab_take(session, _challenge(session, challenge_id)))


@router.post("/challenges/{challenge_id}/withdraw", response_model=ChallengeOut)
def withdraw(challenge_id: str, session: SessionDep) -> ChallengeOut:
    return challenge_out(session, lc.withdraw(session, _challenge(session, challenge_id)))


@router.post("/challenges/{challenge_id}/reopen", response_model=ChallengeOut)
def reopen(challenge_id: str, session: SessionDep) -> ChallengeOut:
    """Put back on board for 14 days."""
    return challenge_out(session, lc.reopen(session, _challenge(session, challenge_id)))


@router.post("/challenges/{challenge_id}/extend", response_model=ChallengeOut)
def extend(challenge_id: str, session: SessionDep) -> ChallengeOut:
    """Extend by 7 days."""
    return challenge_out(session, lc.extend(session, _challenge(session, challenge_id)))


# ---------------------------------------------------------------- marketplace


@router.get("/listings", response_model=list[LabListingOut])
def lab_listings(
    session: SessionDep, status_: Annotated[ListingStatus | None, Query(alias="status")] = None
) -> list[LabListingOut]:
    q = select(Listing)
    # Removed listings are gone for the Lab too, unless asked for explicitly.
    q = q.where(Listing.status == status_) if status_ else q.where(Listing.status != ListingStatus.removed)
    return [lab_listing_out(session, lst) for lst in session.exec(q.order_by(col(Listing.listed_at).desc())).all()]


def _listing(session: SessionDep, listing_id: int) -> Listing:
    lst = session.get(Listing, listing_id)
    if lst is None:
        raise _404("Listing")
    return lst


@router.patch("/listings/{listing_id}", response_model=LabListingOut)
def edit_listing(listing_id: int, body: ListingPatchIn, session: SessionDep) -> LabListingOut:
    """Hide or show a listing and/or change its price (only the Lab sets prices)."""
    new_status = ListingStatus(body.status) if body.status else None
    return lab_listing_out(
        session, lc.update_listing(session, _listing(session, listing_id), new_status, body.price_cents)
    )


@router.delete("/listings/{listing_id}", response_model=LabListingOut)
def remove_listing(listing_id: int, session: SessionDep) -> LabListingOut:
    """Remove from the marketplace; the maker is told and the piece returns to them."""
    return lab_listing_out(session, lc.remove_listing(session, _listing(session, listing_id)))


@router.post("/listings", response_model=LabListingOut, status_code=status.HTTP_201_CREATED)
def lab_made_listing(body: LabListingIn, session: SessionDep) -> LabListingOut:
    """Publish a Lab-made product from a received garment. The donor earns 10% when it sells."""
    garment = session.get(Garment, body.garment_id)
    if garment is None:
        raise _404("Garment")
    item = lc.garment_ready_for_lab(session, garment, "listing")
    if item is None:
        item = Item(garment_id=garment.id, title=body.title, route=ItemRoute.lab, donor_id=lc.donor_for(session, garment))
    item.title, item.project_id = body.title, body.project_id or item.project_id
    item.status = ItemStatus.listed
    session.add(item)
    session.flush()
    listing = Listing(
        item_id=item.id,  # type: ignore[arg-type]
        title=body.title,
        category=body.category,
        price_cents=body.price_cents,
        made_by_label="Made by the Lab",
        source_text=lc.source_text(garment),
        status=ListingStatus.live,
    )
    session.add(listing)
    session.commit()
    session.refresh(listing)
    return lab_listing_out(session, listing)


# ---------------------------------------------------------------- payouts


@router.get("/payouts", response_model=list[LabPayoutOut])
def lab_payouts(
    session: SessionDep, status_: Annotated[PayoutStatus | None, Query(alias="status")] = None
) -> list[LabPayoutOut]:
    q = select(Payout)
    if status_:
        q = q.where(Payout.status == status_)
    return [lab_payout_out(session, p) for p in session.exec(q.order_by(col(Payout.created_at).desc())).all()]


@router.post("/payouts/{payout_id}/pay", response_model=LabPayoutOut)
def pay(payout_id: int, session: SessionDep) -> LabPayoutOut:
    """Mark a payout request as paid (simulated: no bank transfer)."""
    payout = session.get(Payout, payout_id)
    if payout is None:
        raise _404("Payout")
    return lab_payout_out(session, lc.pay_payout(session, payout))
