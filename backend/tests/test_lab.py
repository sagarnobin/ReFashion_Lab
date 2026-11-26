from fastapi.testclient import TestClient
from sqlalchemy import func
from sqlmodel import Session, select

from app.models import Item, LedgerEntry, Order, OrderLine
from tests.conftest import auth, upload


def test_drop_off_list(client: TestClient, lab_token: str) -> None:
    rows = client.get("/api/lab/drop-offs", headers=auth(lab_token)).json()
    assert {r["code"]: r["status"] for r in rows} == {"4K7Q": "waiting", "7RM2": "waiting", "9PX1": "received"}
    waiting = client.get("/api/lab/drop-offs?status=waiting", headers=auth(lab_token)).json()
    assert {r["code"] for r in waiting} == {"4K7Q", "7RM2"}


def test_receive_make(client: TestClient, session: Session, lab_token: str, noora_token: str) -> None:
    res = client.post("/api/lab/drop-offs/4K7Q/receive", headers=auth(lab_token), json={"decision": "make"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["drop_off"]["status"] == "received" and body["challenge"] is None
    item = session.get(Item, body["item_id"])
    assert item.route == "lab" and item.donor_id == 2 and item.maker_id is None and item.status == "making"  # type: ignore[union-attr]
    entry = next(e for e in client.get("/api/me/items", headers=auth(noora_token)).json() if e["garment_id"] == "RF-0159")
    assert entry["kind"] == "item" and entry["role"] == "donor"
    again = client.post("/api/lab/drop-offs/4K7Q/receive", headers=auth(lab_token), json={"decision": "make"})
    assert again.status_code == 409


def test_receive_route_c_draft_becomes_challenge(client: TestClient, lab_token: str, noora_token: str) -> None:
    res = client.post("/api/lab/drop-offs/7RM2/receive", headers=auth(lab_token), json={"decision": "challenge"})
    assert res.status_code == 200, res.text
    ch = res.json()["challenge"]
    assert ch["id"] == "CH-032" and ch["title"] == "Flannel shirt into cushion covers"
    # Cushion cover: rulebook price €10–14 → €12 suggestion → maker 70% of €11.00
    assert ch["status"] == "open" and ch["donor_name"] == "Mari S." and ch["est_earning_cents"] == 770
    board = {c["id"] for c in client.get("/api/challenges", headers=auth(noora_token)).json()}
    assert "CH-032" in board


def test_receive_route_b_as_challenge_needs_details(client: TestClient, lab_token: str) -> None:
    h = auth(lab_token)
    assert client.post("/api/lab/drop-offs/4K7Q/receive", headers=h, json={"decision": "challenge"}).status_code == 422
    res = client.post(
        "/api/lab/drop-offs/4K7Q/receive",
        headers=h,
        json={"decision": "challenge", "title": "Flannel shirt into a cushion", "level": "Easy", "project_id": "envelope_cushion"},
    )
    assert res.status_code == 200 and res.json()["challenge"]["id"] == "CH-033"


def test_lab_new_challenge_from_received_garment(client: TestClient, lab_token: str) -> None:
    h = auth(lab_token)
    body = {"garment_id": "RF-0154", "title": "Jeans into a patchwork tote", "level": "Medium", "project_id": "patchwork_tote"}
    res = client.post("/api/lab/challenges", headers=h, json=body)
    assert res.status_code == 201, res.text
    assert res.json()["id"] == "CH-033" and res.json()["donor_name"] == "Ville H."
    # 9PX1's garment is now a challenge, so it can't be used twice.
    assert client.post("/api/lab/challenges", headers=h, json=body).status_code == 409
    # A garment still waiting at drop-off can't be used yet.
    assert client.post("/api/lab/challenges", headers=h, json=body | {"garment_id": "RF-0159"}).status_code == 409


def test_lab_made_listing(client: TestClient, lab_token: str, noora_token: str) -> None:
    h = auth(lab_token)
    body = {"garment_id": "RF-0154", "title": "Denim patchwork tote", "category": "Bags", "price_cents": 1500}
    res = client.post("/api/lab/listings", headers=h, json=body)
    assert res.status_code == 201, res.text
    listing = res.json()
    assert listing["made_by"] == "lab" and listing["donor_name"] == "Ville H." and listing["status"] == "live"
    assert any(r["id"] == listing["id"] for r in client.get("/api/listings").json())
    # Brand-new garment not yet received → 409
    gid = upload(client, noora_token).json()["id"]
    assert client.post("/api/lab/listings", headers=h, json=body | {"garment_id": gid}).status_code == 409


def test_listing_hide_show_remove(client: TestClient, session: Session, lab_token: str) -> None:
    h = auth(lab_token)
    assert client.patch("/api/lab/listings/1", headers=h, json={"status": "hidden"}).json()["status"] == "hidden"
    assert 1 not in {r["id"] for r in client.get("/api/listings").json()}
    assert client.patch("/api/lab/listings/1", headers=h, json={"status": "live"}).json()["status"] == "live"
    assert client.patch("/api/lab/listings/7", headers=h, json={"status": "live"}).status_code == 409  # sold
    assert client.patch("/api/lab/listings/1", headers=h, json={"status": "sold"}).status_code == 422
    removed = client.delete("/api/lab/listings/1", headers=h)
    assert removed.status_code == 200 and removed.json()["status"] == "removed"
    assert session.get(Item, 1).status == "returned"  # type: ignore[union-attr]  # back to Elias
    assert client.delete("/api/lab/listings/1", headers=h).status_code == 409
    statuses = {r["id"]: r["status"] for r in client.get("/api/lab/listings", headers=h).json()}
    # Removed rows leave the Lab list too (M5); they're still there with ?status=removed.
    assert 1 not in statuses and statuses[6] == "hidden" and len(statuses) == 17


def test_overview_matches_rows(client: TestClient, session: Session, lab_token: str) -> None:
    o = client.get("/api/lab/overview?period=all", headers=auth(lab_token)).json()
    lines = session.exec(select(OrderLine)).all()
    assert o["sales_cents"] == sum(line.price_cents for line in lines)
    assert o["orders"] == len(session.exec(select(Order)).all()) == 10
    lab = session.exec(select(func.sum(LedgerEntry.amount_cents)).where(LedgerEntry.share == "lab")).one()
    assert o["lab_share_cents"] == lab
    assert o["fee_cents"] == 100 * len(lines)
    assert o["pipeline"] == {
        "drop_offs_waiting": 2,
        "being_made": 2,  # RF-0157 (Noora) and 9PX1 (Lab)
        "open_challenges": 5,
        "waiting_qc": 5,
        "listed": 5,
        "sold": 12,
    }
    assert o["payout_requests"] == 1
    totes = next(p for p in o["products"] if p["title"] == "Jeans-leg tote")
    assert totes["sold"] == 4 and totes["revenue_cents"] == 5600 and totes["made_by"] == "Lab and makers"


def test_overview_periods(client: TestClient, lab_token: str) -> None:
    h = auth(lab_token)
    today = client.get("/api/lab/overview?period=today", headers=h).json()
    week = client.get("/api/lab/overview?period=week", headers=h).json()
    full = client.get("/api/lab/overview?period=all", headers=h).json()
    assert today["sales_cents"] <= week["sales_cents"] <= full["sales_cents"]
    assert week["orders"] < full["orders"]
    assert client.get("/api/lab/overview?period=year", headers=h).status_code == 422
