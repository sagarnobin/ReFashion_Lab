from fastapi.testclient import TestClient

from tests.conftest import auth


def test_noora_profile_list(client: TestClient, noora_token: str) -> None:
    res = client.get("/api/me/items", headers=auth(noora_token))
    assert res.status_code == 200
    by_garment = {e["garment_id"]: e for e in res.json()}
    assert {"RF-0157", "RF-0161", "RF-0160", "RF-0150", "RF-0159"} <= set(by_garment)

    making = by_garment["RF-0157"]
    assert making["status"] == "making" and (making["guide_step"], making["guide_steps"]) == (3, 7)
    assert making["route_text"] == "Made by you"
    assert [s["at"] is not None for s in making["trail"]] == [True, False, False, False, False]

    assert by_garment["RF-0160"]["route_text"] == "Challenge CH-022 · you are the maker"
    returned = by_garment["RF-0150"]
    assert returned["status"] == "returned" and returned["feedback"].startswith("The bottom seam is coming loose")
    drop = by_garment["RF-0159"]
    assert drop["kind"] == "drop_off" and drop["code"] == "4K7Q" and drop["status"] == "drop_off"
    sold = by_garment["RF-0133"]
    assert sold["status"] == "sold" and all(s["at"] is not None for s in sold["trail"])


def test_limit(client: TestClient, noora_token: str) -> None:
    assert len(client.get("/api/me/items?limit=3", headers=auth(noora_token)).json()) == 3


def test_noora_earnings_match_profile_mockup(client: TestClient, noora_token: str) -> None:
    e = client.get("/api/me/earnings", headers=auth(noora_token)).json()
    assert (e["ready_cents"], e["paid_out_cents"], e["earned_cents"]) == (730, 800, 1530)
    assert e["waiting_items"] == 2  # RF-0161 and RF-0160 are in check
    assert e["donor_garments"] == 1
    rows = {r["piece"]: r for r in e["sales"]}
    assert (rows["T-shirt yarn bath mat"]["you_cents"], rows["T-shirt yarn bath mat"]["lab_cents"]) == (1190, 510)
    s = rows["Scrunchie set"]
    assert (s["role"], s["fee_cents"], s["you_cents"], s["lab_cents"], s["other_cents"]) == ("maker", 100, 280, 80, 40)
    p = rows["Corduroy pencil roll"]
    assert (p["role"], p["you_cents"], p["lab_cents"]) == ("donor", 60, 540)


def test_payout_request(client: TestClient, noora_token: str, lab_token: str) -> None:
    res = client.post("/api/me/payouts", headers=auth(noora_token))
    assert res.status_code == 201 and res.json()["amount_cents"] == 730 and res.json()["status"] == "requested"
    e = client.get("/api/me/earnings", headers=auth(noora_token)).json()
    assert (e["ready_cents"], e["requested_cents"]) == (0, 730)
    assert client.post("/api/me/payouts", headers=auth(noora_token)).status_code == 409

    pending = client.get("/api/lab/payouts?status=requested", headers=auth(lab_token)).json()
    mine = next(p for p in pending if p["user_name"] == "Noora P.")
    paid = client.post(f"/api/lab/payouts/{mine['id']}/pay", headers=auth(lab_token))
    assert paid.status_code == 200 and paid.json()["status"] == "paid"
    assert client.post(f"/api/lab/payouts/{mine['id']}/pay", headers=auth(lab_token)).status_code == 409
    e = client.get("/api/me/earnings", headers=auth(noora_token)).json()
    assert (e["ready_cents"], e["paid_out_cents"]) == (0, 1530)


def test_lab_has_no_member_screens(client: TestClient, lab_token: str) -> None:
    for path in ("/api/me/items", "/api/me/earnings", "/api/challenges"):
        assert client.get(path, headers=auth(lab_token)).status_code == 403
