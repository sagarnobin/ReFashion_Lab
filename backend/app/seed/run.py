"""Wipe our tables and insert the seed in one transaction. Used by `python -m app.seed` and
POST /api/lab/reset. Touches only the tables defined in app.models; never drops anything."""

from datetime import UTC, datetime, timedelta
from functools import lru_cache

from sqlalchemy import Integer, delete, func, text
from sqlmodel import Session, SQLModel, select

from app.config import get_settings
from app.enums import GuideLabel, LedgerShare, PayoutStatus, QCDecision, Role
from app.guide.enrich import picture_alt, picture_key
from app.guide.prepare import notes_for
from app.guide.profile import RouteAAnswers, build_profile
from app.rulebook import get_rulebook
from app.models import (
    TABLES_DELETE_ORDER,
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
)
from app.security import hash_password
from app.seed import data as d
from app.services.splits import split_sale

# Tables with an integer, auto-incrementing id (their Postgres sequences are moved past the seed).
INT_ID_TABLES = [
    m.__tablename__  # type: ignore[attr-defined]
    for m in TABLES_DELETE_ORDER
    if "id" in m.__table__.c and isinstance(m.__table__.c["id"].type, Integer)  # type: ignore[attr-defined]
]


@lru_cache(maxsize=8)
def _hash(password: str) -> str:
    # bcrypt is slow on purpose; one hash per distinct password per process is enough for the seed.
    return hash_password(password)


def seed_guide(session: Session, created_at: datetime) -> Guide:
    """RF-0157's guide: the rulebook template (Lab-verified) with the notes that fit Noora's jeans."""
    rb = get_rulebook()
    project = rb.projects[d.GUIDE_PROJECT]
    garment = session.get(Garment, d.ITEMS[d.GUIDE_ITEM][0])
    assert garment is not None
    answers = RouteAAnswers.model_validate(d.PROFILES["RF-0157"]["route_a"])
    notes = {n.step: n.note for n in reversed(notes_for(project, build_profile(rb, garment, answers)))}
    steps = [
        {
            "no": n,
            "tag": s.tag,
            "variant": s.variant,
            "picture": picture_key(rb, s.tag, s.variant),
            "picture_alt": picture_alt(rb, s.tag, s.variant),
            "title": s.title,
            "text": s.text,
            "done_when": s.done_when,
            "safety": rb.tags[s.tag].safety,
            "note": notes.get(n),
        }
        for n, s in enumerate(project.steps, start=1)
    ]
    return Guide(
        id=1,
        item_id=d.GUIDE_ITEM,
        title=project.title,
        steps=steps,
        label=GuideLabel.lab_verified,
        rulebook_version=rb.version,
        created_at=created_at,
    )


def _made_by(item: Item, names: dict[int, str]) -> str:
    return "Made by the Lab" if item.maker_id is None else f"Made by {names[item.maker_id]}"


def reset_and_seed(session: Session, now: datetime | None = None) -> dict[str, int]:
    settings = get_settings()
    now = now or datetime.now(UTC)

    def ago(days: float) -> datetime:
        return now - timedelta(days=days)

    for model in TABLES_DELETE_ORDER:
        session.exec(delete(model))  # type: ignore[call-overload]
    session.flush()

    # Users: fixed ids, admin = 1. created_at = now, which also ends every session issued before.
    session.add(
        User(
            id=d.ADMIN_ID,
            name=d.ADMIN_NAME,
            email=settings.admin_email.strip().lower(),
            password_hash=_hash(settings.admin_password),
            role=Role.lab,
            created_at=now,
        )
    )
    member_hash = _hash(settings.seed_member_password)
    for uid, name, email in d.MEMBERS:
        session.add(User(id=uid, name=name, email=email, password_hash=member_hash, role=Role.member, created_at=now))
    session.flush()
    names = {uid: name for uid, name, _ in d.MEMBERS}

    for gid, (owner, gtype, fabric, size, issues, desc, days) in d.GARMENTS.items():
        session.add(
            Garment(
                id=gid,
                owner_id=owner,
                type=gtype,
                fabric=fabric,
                size=size,
                issues=issues,
                description=desc,
                profile=d.PROFILES.get(gid, {}),
                created_at=ago(days + 1),
            )
        )
    session.flush()

    items: dict[int, Item] = {}
    for iid, (gid, title, route, maker, donor, status, project, days) in d.ITEMS.items():
        items[iid] = Item(
            id=iid,
            garment_id=gid,
            title=title,
            route=route,
            maker_id=maker,
            donor_id=donor,
            status=status,
            project_id=project,
            created_at=ago(days + 1),
            updated_at=ago(days),
        )
        session.add(items[iid])
    session.flush()

    session.add(seed_guide(session, ago(2)))
    for n, step_no in enumerate(d.GUIDE_STEPS_DONE, start=1):
        session.add(StepProgress(id=n, item_id=d.GUIDE_ITEM, step_no=step_no, done_at=ago(1.5 - n * 0.2)))

    listings: dict[int, Listing] = {}
    for lid, (iid, title, category, price, source, status, days) in d.LISTINGS.items():
        listings[lid] = Listing(
            id=lid,
            item_id=iid,
            title=title,
            category=category,
            price_cents=price,
            made_by_label=_made_by(items[iid], names),
            source_text=source,
            status=status,
            listed_at=ago(days),
        )
        session.add(listings[lid])
    session.flush()

    line_id = ledger_id = 0
    for oid, (buyer, delivery, listing_ids, days) in d.ORDERS.items():
        subtotal = sum(listings[lid].price_cents for lid in listing_ids)
        delivery_cents = d.POST_CENTS if delivery == d.POST else 0
        session.add(
            Order(
                id=oid,
                buyer_id=buyer,
                delivery=delivery,
                delivery_cents=delivery_cents,
                total_cents=subtotal + delivery_cents,
                paid_at=ago(days),
                created_at=ago(days),
            )
        )
        session.flush()
        for lid in listing_ids:
            listing, item = listings[lid], items[listings[lid].item_id]
            line_id += 1
            session.add(OrderLine(id=line_id, order_id=oid, listing_id=lid, price_cents=listing.price_cents))
            session.flush()
            owner_of = {LedgerShare.maker: item.maker_id, LedgerShare.donor: item.donor_id}
            for share, cents in split_sale(listing.price_cents, item.route, item.donor_id is not None).items():
                ledger_id += 1
                session.add(
                    LedgerEntry(
                        id=ledger_id,
                        order_line_id=line_id,
                        user_id=owner_of.get(share),
                        share=share,
                        amount_cents=cents,
                        created_at=ago(days),
                    )
                )

    for pid, uid, cents, status, days in d.PAYOUTS:
        session.add(Payout(id=pid, user_id=uid, amount_cents=cents, status=PayoutStatus(status), created_at=ago(days)))

    for cid, (iid, title, material, level, tools, earn, status, claimed_by, created, left) in d.CHALLENGES.items():
        claimed_days = d.CHALLENGE_CLAIMED_DAYS_AGO.get(cid)
        session.add(
            Challenge(
                id=cid,
                item_id=iid,
                title=title,
                material=material,
                level=level,
                tools=tools,
                est_earning_cents=earn,
                status=status,
                claimed_by=claimed_by,
                claimed_at=ago(claimed_days) if claimed_days is not None else None,
                expires_at=now + timedelta(days=left),
                created_at=ago(created),
            )
        )

    for code, (gid, route, status, received_by, days, draft) in d.DROP_OFFS.items():
        session.add(
            DropOff(
                code=code,
                garment_id=gid,
                route=route,
                status=status,
                challenge_draft=draft,
                received_by=received_by,
                received_at=ago(days - 0.5) if received_by else None,
                expires_at=ago(days) + timedelta(days=7),
                created_at=ago(days),
            )
        )

    for rid, iid, decision, checklist, feedback, days in d.QC_REVIEWS:
        session.add(
            QCReview(
                id=rid,
                item_id=iid,
                reviewer_id=d.ADMIN_ID,
                checklist=checklist,
                decision=QCDecision(decision),
                feedback=feedback,
                created_at=ago(days),
            )
        )
    session.flush()

    if session.get_bind().dialect.name == "postgresql":
        _sync_sequences(session)

    session.commit()
    return counts(session)


def _sync_sequences(session: Session) -> None:
    """We inserted explicit ids, so move each sequence past MAX(id); the next sign-up gets id 7."""
    for table in INT_ID_TABLES:
        session.exec(  # type: ignore[call-overload]
            text(
                f"SELECT setval(pg_get_serial_sequence('{table}', 'id'), "
                f'COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM "{table}"'
            )
        )


def counts(session: Session) -> dict[str, int]:
    out: dict[str, int] = {}
    for model in reversed(TABLES_DELETE_ORDER):
        table: SQLModel = model  # type: ignore[assignment]
        out[model.__tablename__] = session.exec(select(func.count()).select_from(table)).one()  # type: ignore[attr-defined, arg-type]
    return out
