"""M5 additions: QC counters, garments the Lab can use, removed listings hidden."""

from fastapi.testclient import TestClient

from tests.conftest import QC_ALL, auth


def test_qc_stats_count_today(client: TestClient, lab_token: str) -> None:
    h = auth(lab_token)
    s0 = client.get("/api/lab/qc/stats", headers=h).json()
    assert s0 == {"pending": 5, "approved_today": 0, "returned_today": 0}
    client.post("/api/lab/qc/10", headers=h, json={"checklist": QC_ALL, "decision": "approve", "price_cents": 1400})
    client.post("/api/lab/qc/14", headers=h, json={"checklist": QC_ALL, "decision": "return", "feedback": "Re-stitch the pocket."})
    client.post("/api/lab/qc/13", headers=h, json={"checklist": QC_ALL, "decision": "refine"})
    assert client.get("/api/lab/qc/stats", headers=h).json() == {"pending": 2, "approved_today": 1, "returned_today": 1}


def available(client: TestClient, token: str, for_: str) -> dict[str, dict]:
    res = client.get(f"/api/lab/garments/available?for={for_}", headers=auth(token))
    assert res.status_code == 200
    return {g["garment_id"]: g for g in res.json()}


def test_available_for_challenge(client: TestClient, lab_token: str) -> None:
    got = available(client, lab_token, "challenge")
    # 9PX1 (received, Lab is making it) only. 4K7Q / 7RM2 are still waiting at drop-off.
    assert set(got) == {"RF-0154"}
    g = got["RF-0154"]
    assert g["code"] == "9PX1" and g["kind"] == "lab_bench" and g["label"] == "9PX1 · Jeans (Ville H.)"

    client.post("/api/lab/drop-offs/4K7Q/receive", headers=auth(lab_token), json={"decision": "make"})
    assert set(available(client, lab_token, "challenge")) == {"RF-0154", "RF-0159"}


def test_available_for_listing_includes_lab_taken_challenges(client: TestClient, lab_token: str) -> None:
    h = auth(lab_token)
    assert "RF-0147" not in available(client, lab_token, "listing")
    client.post("/api/lab/challenges/CH-028/take", headers=h)
    got = available(client, lab_token, "listing")
    assert got["RF-0147"]["code"] == "CH-028" and got["RF-0147"]["donor_name"] == "Aino L."
    # ...but a taken challenge is not offered as a new challenge.
    assert "RF-0147" not in available(client, lab_token, "challenge")


def test_every_available_garment_is_accepted(client: TestClient, lab_token: str) -> None:
    h = auth(lab_token)
    client.post("/api/lab/challenges/CH-028/take", headers=h)
    for gid in available(client, lab_token, "listing"):
        res = client.post(
            "/api/lab/listings",
            headers=h,
            json={"garment_id": gid, "title": "Lab piece", "category": "Bags", "price_cents": 1500},
        )
        assert res.status_code == 201, (gid, res.text)
    # Used now, so they are no longer offered, and a second use is refused.
    assert available(client, lab_token, "listing") == {}
    again = client.post(
        "/api/lab/listings", headers=h, json={"garment_id": "RF-0154", "title": "x", "category": "Bags", "price_cents": 1500}
    )
    assert again.status_code == 409


def test_available_for_challenge_is_accepted(client: TestClient, lab_token: str) -> None:
    for gid in available(client, lab_token, "challenge"):
        res = client.post(
            "/api/lab/challenges", headers=auth(lab_token), json={"garment_id": gid, "title": "Jeans into a tote"}
        )
        assert res.status_code == 201
    assert available(client, lab_token, "challenge") == {}


def test_removed_listings_are_hidden_by_default(client: TestClient, lab_token: str) -> None:
    h = auth(lab_token)
    client.delete("/api/lab/listings/1", headers=h)
    ids = {r["id"] for r in client.get("/api/lab/listings", headers=h).json()}
    assert 1 not in ids and len(ids) == 17
    removed = client.get("/api/lab/listings?status=removed", headers=h).json()
    assert [r["id"] for r in removed] == [1]
