from collections import Counter

from fastapi.testclient import TestClient
from sqlalchemy import func
from sqlmodel import Session, select

from app.enums import ItemStatus, ListingStatus
from app.models import (
    Challenge,
    DropOff,
    Garment,
    Item,
    LedgerEntry,
    Listing,
    Order,
    OrderLine,
    User,
)
from app.seed import data as d
from app.services.earnings import member_balance
from app.services.splits import split_sale
from tests.conftest import auth


def test_seed_counts(session: Session) -> None:
    users = session.exec(select(User).order_by(User.id)).all()
    assert [(u.id, u.name, u.role) for u in users] == [
        (1, "Lab desk", "lab"),
        (2, "Noora P.", "member"),
        (3, "Elias R.", "member"),
        (4, "Aino L.", "member"),
        (5, "Ville H.", "member"),
        (6, "Mari S.", "member"),
    ]
    qc = session.exec(select(Item).where(Item.status == ItemStatus.qc_waiting)).all()
    assert sorted(i.garment_id for i in qc) == ["RF-0153", "RF-0155", "RF-0158", "RF-0160", "RF-0161"]

    statuses = Counter(listing.status for listing in session.exec(select(Listing)).all())
    assert statuses[ListingStatus.live] == 5 and statuses[ListingStatus.hidden] == 1
    assert statuses[ListingStatus.sold] == 12  # sales history; RF-0133 is the one LabMarket shows
    assert len(session.exec(select(Challenge)).all()) == 6
    assert len(session.exec(select(DropOff)).all()) == 3


def test_rf_0161_waits_in_qc_not_in_the_marketplace(session: Session) -> None:
    item = session.exec(select(Item).where(Item.garment_id == "RF-0161")).one()
    assert item.status == ItemStatus.qc_waiting and item.maker_id == d.NOORA
    assert session.exec(select(Listing).where(Listing.item_id == item.id)).first() is None


def test_every_listing_traces_to_real_garment_and_people(session: Session) -> None:
    user_ids = set(session.exec(select(User.id)).all())
    for listing in session.exec(select(Listing)).all():
        item = session.get(Item, listing.item_id)
        assert item is not None
        garment = session.get(Garment, item.garment_id)
        assert garment is not None and garment.owner_id in user_ids
        assert item.maker_id is None or item.maker_id in user_ids
        assert item.donor_id is None or item.donor_id in user_ids
        assert (listing.status == ListingStatus.sold) == (item.status == ItemStatus.sold)


def test_every_challenge_points_to_a_garment(session: Session) -> None:
    for ch in session.exec(select(Challenge)).all():
        item = session.get(Item, ch.item_id)
        assert item is not None and item.route == "challenge"
        assert session.get(Garment, item.garment_id) is not None


def test_ledger_rows_add_up_to_each_sale(session: Session) -> None:
    lines = session.exec(select(OrderLine)).all()
    assert len(lines) == 12
    for line in lines:
        rows = session.exec(select(LedgerEntry).where(LedgerEntry.order_line_id == line.id)).all()
        assert sum(r.amount_cents for r in rows) == line.price_cents
        listing = session.get(Listing, line.listing_id)
        item = session.get(Item, listing.item_id)  # type: ignore[union-attr]
        expected = split_sale(line.price_cents, item.route, item.donor_id is not None)  # type: ignore[union-attr]
        assert {r.share: r.amount_cents for r in rows} == expected


def test_buyers_never_buy_their_own_pieces(session: Session) -> None:
    for order in session.exec(select(Order)).all():
        for line in session.exec(select(OrderLine).where(OrderLine.order_id == order.id)).all():
            item = session.get(Item, session.get(Listing, line.listing_id).item_id)  # type: ignore[union-attr]
            assert order.buyer_id not in (item.maker_id, item.donor_id)  # type: ignore[union-attr]


def test_noora_earnings_match_profile(session: Session) -> None:
    mine = session.exec(select(LedgerEntry).where(LedgerEntry.user_id == d.NOORA)).all()
    assert sorted(r.amount_cents for r in mine) == [60, 280, 1190]
    bal = member_balance(session, d.NOORA)
    assert (bal.earned_cents, bal.paid_out_cents, bal.ready_cents) == (1530, 800, 730)


def test_reset_restores_seed_and_ids(client: TestClient, session: Session, lab_token: str) -> None:
    # Change things: a new sign-up and a deleted challenge.
    r = client.post("/api/auth/register", json={"name": "New", "email": "new@example.com", "password": "long-enough"})
    assert r.json()["user"]["id"] == 7  # sign-ups continue after the seeded ids
    session.delete(session.get(Challenge, "CH-031"))
    session.commit()

    res = client.post("/api/lab/reset", headers=auth(lab_token))
    assert res.status_code == 200
    body = res.json()
    assert body["session_cleared"] is True
    assert body["counts"]["users"] == 6 and body["counts"]["challenges"] == 6

    session.expire_all()
    assert session.exec(select(func.count()).select_from(User)).one() == 6
    assert session.get(User, 2).email == "noora@example.com"  # type: ignore[union-attr]
    assert session.get(Challenge, "CH-031") is not None
    # A sign-up after the reset gets id 7 again, never a seeded id.
    r2 = client.post("/api/auth/register", json={"name": "Again", "email": "again@example.com", "password": "long-enough"})
    assert r2.json()["user"]["id"] == 7


def test_reset_ends_old_sessions(client: TestClient, session: Session, noora_token: str) -> None:
    from datetime import UTC, datetime, timedelta

    from app.seed.run import reset_and_seed

    reset_and_seed(session, now=datetime.now(UTC) + timedelta(seconds=2))
    res = client.get("/api/auth/me", headers=auth(noora_token))
    assert res.status_code == 401


def test_member_cannot_reset(client: TestClient, noora_token: str) -> None:
    assert client.post("/api/lab/reset", headers=auth(noora_token)).status_code == 403
