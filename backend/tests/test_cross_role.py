"""The booth demo, end to end on the server (design/tech-design.md, demo script)."""

from fastapi.testclient import TestClient

from tests.conftest import ADMIN_EMAIL, ADMIN_PASSWORD, QC_ALL, auth, upload

TOTE = 10  # RF-0161


def test_demo_script(client: TestClient, noora_token: str, elias_token: str, lab_token: str, login) -> None:  # type: ignore[no-untyped-def]
    n, e, lab = auth(noora_token), auth(elias_token), auth(lab_token)

    # 1. Noora gives a garment and hands it to the Lab (Route B).
    gid = upload(client, noora_token).json()["id"]
    code = client.post("/api/items", headers=n, json={"garment_id": gid, "route": "lab"}).json()["drop_off"]["code"]
    tote = next(x for x in client.get("/api/me/items", headers=n).json() if x["id"] == TOTE)
    assert tote["status"] == "qc_waiting"

    before_earn = client.get("/api/me/earnings", headers=n).json()["earned_cents"]
    before_sales = client.get("/api/lab/overview?period=today", headers=lab).json()["sales_cents"]

    # 2. The Lab receives the drop-off and approves Noora's tote: it goes live.
    assert code in {d["code"] for d in client.get("/api/lab/drop-offs?status=waiting", headers=lab).json()}
    assert client.post(f"/api/lab/drop-offs/{code}/receive", headers=lab, json={"decision": "make"}).status_code == 200
    listing = client.post(f"/api/lab/qc/{TOTE}", headers=lab, json={"checklist": QC_ALL, "decision": "approve", "price_cents": 1400}).json()["listing"]
    assert listing["id"] in {r["id"] for r in client.get("/api/listings").json()}

    # 3. Noora sees "Listed".
    assert next(x for x in client.get("/api/me/items", headers=n).json() if x["id"] == TOTE)["status"] == "listed"

    # 4. Elias buys it.
    order = client.post("/api/orders", headers=e, json={"listing_ids": [listing["id"]], "delivery": "pickup"})
    assert order.status_code == 201 and order.json()["id"] == "OR-2041"
    assert listing["id"] not in {r["id"] for r in client.get("/api/listings").json()}

    # 5. The split reaches Noora's earnings and the Lab overview.
    after = client.get("/api/me/earnings", headers=n).json()
    assert after["earned_cents"] - before_earn == 910  # 70% of (€14 − €1 fee)
    assert any(r["piece"] == "Jeans-leg tote" and r["you_cents"] == 910 for r in after["sales"])
    assert client.get("/api/lab/overview?period=today", headers=lab).json()["sales_cents"] - before_sales == 1400
    assert next(x for x in client.get("/api/me/items", headers=n).json() if x["id"] == TOTE)["status"] == "sold"

    # 6. Reset restores the seed and ends every session.
    reset = client.post("/api/lab/reset", headers=lab)
    assert reset.status_code == 200 and reset.json()["session_cleared"]
    fresh = login(ADMIN_EMAIL, ADMIN_PASSWORD, "lab")
    qc = {r["item_id"] for r in client.get("/api/lab/qc", headers=auth(fresh)).json()}
    assert TOTE in qc
    assert len(client.get("/api/listings").json()) == 5
