from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.models import Item, LedgerEntry, Listing, Order, OrderLine
from app.services.splits import split_sale
from tests.conftest import auth


def test_public_marketplace_is_live_only(client: TestClient) -> None:
    res = client.get("/api/listings")  # no token
    assert res.status_code == 200
    rows = res.json()
    assert {r["garment_id"] for r in rows} == {"RF-0138", "RF-0129", "RF-0126", "RF-0117", "RF-0112"}
    assert all(r["status"] == "live" for r in rows)
    cushion = next(r for r in rows if r["garment_id"] == "RF-0138")
    assert cushion["made_by_label"] == "Made by Elias R." and cushion["source_text"] == "a flannel shirt"


def test_marketplace_filters(client: TestClient) -> None:
    lab = {r["garment_id"] for r in client.get("/api/listings?made_by=lab").json()}
    makers = {r["garment_id"] for r in client.get("/api/listings?made_by=makers").json()}
    assert lab == {"RF-0129", "RF-0112"} and makers == {"RF-0138", "RF-0126", "RF-0117"}
    bags = client.get("/api/listings?category=Bags").json()
    assert [r["title"] for r in bags] == ["Patchwork laptop sleeve"]


def test_checkout_writes_order_and_splits(client: TestClient, session: Session, noora_token: str) -> None:
    res = client.post("/api/orders", headers=auth(noora_token), json={"listing_ids": [1, 2], "delivery": "pickup"})
    assert res.status_code == 201, res.text
    order = res.json()
    assert order["id"] == "OR-2041" and order["total_cents"] == 1600 and order["simulated"] is True
    assert [line["title"] for line in order["lines"]] == ["Flannel cushion cover", "Scrunchie set of three"]

    for lid in (1, 2):
        listing = session.get(Listing, lid)
        item = session.get(Item, listing.item_id)  # type: ignore[union-attr]
        assert listing.status == "sold" and item.status == "sold"  # type: ignore[union-attr]
        line = session.exec(select(OrderLine).where(OrderLine.listing_id == lid, OrderLine.order_id == "OR-2041")).one()
        rows = session.exec(select(LedgerEntry).where(LedgerEntry.order_line_id == line.id)).all()
        assert {r.share: r.amount_cents for r in rows} == split_sale(listing.price_cents, item.route, item.donor_id is not None)  # type: ignore[union-attr]
    # Elias made the cushion (DIY): he gets 70% of €10.00.
    elias = session.exec(select(LedgerEntry).where(LedgerEntry.user_id == 3, LedgerEntry.amount_cents == 700)).all()
    assert len(elias) == 1
    assert client.get("/api/me/orders/OR-2041", headers=auth(noora_token)).status_code == 200
    assert {r["id"] for r in client.get("/api/listings").json()}.isdisjoint({1, 2})


def test_post_delivery_adds_490(client: TestClient, noora_token: str) -> None:
    res = client.post("/api/orders", headers=auth(noora_token), json={"listing_ids": [3], "delivery": "post"})
    assert res.json()["total_cents"] == 1600 + 490 and res.json()["delivery_cents"] == 490


def test_unavailable_listing_conflicts_and_writes_nothing(client: TestClient, session: Session, noora_token: str) -> None:
    before = len(session.exec(select(Order)).all())
    res = client.post("/api/orders", headers=auth(noora_token), json={"listing_ids": [1, 6, 7, 999]})
    assert res.status_code == 409
    assert res.json()["detail"]["listing_ids"] == [6, 7, 999]  # hidden, sold, missing
    session.expire_all()
    assert len(session.exec(select(Order)).all()) == before
    assert session.get(Listing, 1).status == "live"  # type: ignore[union-attr]


def test_cannot_buy_twice(client: TestClient, noora_token: str, elias_token: str) -> None:
    assert client.post("/api/orders", headers=auth(noora_token), json={"listing_ids": [4]}).status_code == 201
    assert client.post("/api/orders", headers=auth(elias_token), json={"listing_ids": [4]}).status_code == 409
    assert client.post("/api/orders", headers=auth(elias_token), json={"listing_ids": [5, 5]}).status_code == 422
    assert client.post("/api/orders", headers=auth(elias_token), json={"listing_ids": []}).status_code == 422


def test_someone_elses_order_is_hidden(client: TestClient, noora_token: str, elias_token: str) -> None:
    client.post("/api/orders", headers=auth(noora_token), json={"listing_ids": [4]})
    assert client.get("/api/me/orders/OR-2041", headers=auth(elias_token)).status_code == 404
    assert client.get("/api/me/orders/OR-2031", headers=auth(noora_token)).status_code == 404
