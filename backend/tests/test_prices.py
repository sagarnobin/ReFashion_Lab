"""Only the Lab sets prices: members can't send one anywhere, and approving needs an explicit price."""

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.models import DropOff, Garment, Item, Listing, Order
from tests.conftest import JPEG, QC_ALL, auth, upload

TOTE = 10  # RF-0161, waiting in QC


def counts(session: Session) -> tuple[int, int, int]:
    session.expire_all()
    return (
        len(session.exec(select(Garment)).all()),
        len(session.exec(select(DropOff)).all()),
        len(session.exec(select(Order)).all()),
    )


def test_member_upload_with_price_is_rejected(client: TestClient, session: Session, noora_token: str) -> None:
    before = counts(session)
    for field in ("price_cents", "price", "suggested_price"):
        res = upload(client, noora_token, **{field: "2500"})
        assert res.status_code == 422, field
        assert res.json()["detail"] == "Only the Lab sets prices"
    assert counts(session) == before


@pytest.mark.parametrize("field", ["price_cents", "price"])
def test_member_route_b_and_c_with_price_are_rejected(
    client: TestClient, session: Session, noora_token: str, field: str
) -> None:
    gid = upload(client, noora_token).json()["id"]
    before = counts(session)
    for body in (
        {"garment_id": gid, "route": "lab", field: 2500},
        {"garment_id": gid, "route": "challenge", "title": "T", "level": "Easy", field: 2500},
    ):
        res = client.post("/api/items", headers=auth(noora_token), json=body)
        assert res.status_code == 422
        assert res.json()["detail"] == "Only the Lab sets prices"
    assert counts(session) == before
    # A price in the query string is refused too.
    res = client.post(f"/api/items?{field}=2500", headers=auth(noora_token), json={"garment_id": gid, "route": "lab"})
    assert res.status_code == 422


def test_member_submit_and_claim_with_price_are_rejected(
    client: TestClient, session: Session, noora_token: str, lab_token: str
) -> None:
    # Get RF-0161 back to "returned" so Noora could resubmit it.
    client.post(
        f"/api/lab/qc/{TOTE}",
        headers=auth(lab_token),
        json={"checklist": QC_ALL, "decision": "return", "feedback": "Please re-stitch the strap ends."},
    )
    res = client.post(f"/api/items/{TOTE}/submit", headers=auth(noora_token), json={"price_cents": 9900})
    assert res.status_code == 422
    session.expire_all()
    assert session.get(Item, TOTE).status == "returned"  # type: ignore[union-attr]
    assert client.post("/api/challenges/CH-031/claim", headers=auth(noora_token), json={"price": 1}).status_code == 422
    assert client.post("/api/challenges/CH-031/claim", headers=auth(noora_token)).status_code == 200


def test_buyer_cannot_set_the_price(client: TestClient, session: Session, noora_token: str) -> None:
    before = counts(session)
    res = client.post("/api/orders", headers=auth(noora_token), json={"listing_ids": [1], "price_cents": 100})
    assert res.status_code == 422
    assert counts(session) == before
    session.expire_all()
    assert session.get(Listing, 1).status == "live"  # type: ignore[union-attr]
    # Any other unknown field is refused as well.
    assert client.post("/api/orders", headers=auth(noora_token), json={"listing_ids": [1], "total": 1}).status_code == 422


def test_member_payout_with_price_is_rejected(client: TestClient, noora_token: str) -> None:
    assert client.post("/api/me/payouts", headers=auth(noora_token), json={"price_cents": 5}).status_code == 422


def test_approve_without_price_is_rejected(client: TestClient, session: Session, lab_token: str) -> None:
    res = client.post(f"/api/lab/qc/{TOTE}", headers=auth(lab_token), json={"checklist": QC_ALL, "decision": "approve"})
    assert res.status_code == 422
    assert "Set a price before approving" in str(res.json()["detail"])
    session.expire_all()
    assert session.get(Item, TOTE).status == "qc_waiting"  # type: ignore[union-attr]
    assert session.exec(select(Listing).where(Listing.item_id == TOTE)).first() is None


def test_approve_with_price_lists_at_that_price(client: TestClient, lab_token: str) -> None:
    res = client.post(
        f"/api/lab/qc/{TOTE}", headers=auth(lab_token), json={"checklist": QC_ALL, "decision": "approve", "price_cents": 1550}
    )
    assert res.status_code == 200
    assert res.json()["listing"]["price_cents"] == 1550


def test_return_and_refine_need_no_price(client: TestClient, lab_token: str) -> None:
    h = auth(lab_token)
    assert client.post(f"/api/lab/qc/{TOTE}", headers=h, json={"checklist": QC_ALL, "decision": "refine"}).status_code == 200
    res = client.post(
        f"/api/lab/qc/{TOTE}", headers=h, json={"checklist": QC_ALL, "decision": "return", "feedback": "Loose strap stitching."}
    )
    assert res.status_code == 200


def test_qc_suggests_a_price(client: TestClient, lab_token: str) -> None:
    rows = {r["item_id"]: r for r in client.get("/api/lab/qc", headers=auth(lab_token)).json()}
    assert rows[TOTE]["suggested_price_cents"] == 1400


def test_lab_reprices_a_listing(client: TestClient, lab_token: str, noora_token: str) -> None:
    h = auth(lab_token)
    res = client.patch("/api/lab/listings/1", headers=h, json={"price_cents": 1250})
    assert res.status_code == 200 and res.json()["price_cents"] == 1250 and res.json()["status"] == "live"
    public = {r["id"]: r for r in client.get("/api/listings").json()}
    assert public[1]["price_cents"] == 1250
    both = client.patch("/api/lab/listings/1", headers=h, json={"status": "hidden", "price_cents": 1300})
    assert both.json()["status"] == "hidden" and both.json()["price_cents"] == 1300
    assert client.patch("/api/lab/listings/1", headers=h, json={}).status_code == 422
    assert client.patch("/api/lab/listings/1", headers=h, json={"price_cents": 50}).status_code == 422
    assert client.patch("/api/lab/listings/7", headers=h, json={"price_cents": 900}).status_code == 409  # sold
    # Members can't reach the Lab route at all.
    assert client.patch("/api/lab/listings/1", headers=auth(noora_token), json={"price_cents": 1}).status_code == 403


def test_garment_upload_without_price_still_works(client: TestClient, noora_token: str) -> None:
    res = client.post(
        "/api/garments", headers=auth(noora_token), data={"type": "Jeans"}, files={"photo": ("a.jpg", JPEG, "image/jpeg")}
    )
    assert res.status_code == 201
