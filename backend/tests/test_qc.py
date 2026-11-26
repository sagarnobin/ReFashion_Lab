from fastapi.testclient import TestClient

from tests.conftest import QC_ALL, auth

TOTE = 10  # RF-0161, Noora's Jeans-leg tote, waiting in QC


def mine(client: TestClient, token: str, item_id: int) -> dict:
    res = client.get(f"/api/me/items/{item_id}", headers=auth(token))
    assert res.status_code == 200, res.text
    return res.json()


def test_qc_queue(client: TestClient, lab_token: str) -> None:
    rows = client.get("/api/lab/qc", headers=auth(lab_token)).json()
    assert {r["garment_id"] for r in rows} == {"RF-0161", "RF-0160", "RF-0158", "RF-0155", "RF-0153"}
    tote = next(r for r in rows if r["item_id"] == TOTE)
    assert tote["suggested_price_cents"] == 1400 and tote["suggested_category"] == "Bags"
    assert tote["maker_name"] == "Noora P." and tote["route_text"] == "Made it yourself"
    scrunchies = next(r for r in rows if r["garment_id"] == "RF-0160")
    assert scrunchies["route_text"] == "Challenge CH-022"


def test_approve_needs_all_four_checks(client: TestClient, lab_token: str) -> None:
    res = client.post(
        f"/api/lab/qc/{TOTE}", headers=auth(lab_token), json={"checklist": QC_ALL | {"threads": False}, "decision": "approve", "price_cents": 1400}
    )
    assert res.status_code == 422 and "1 check left" in res.json()["detail"]
    res = client.post(f"/api/lab/qc/{TOTE}", headers=auth(lab_token), json={"checklist": {"seams": True}, "decision": "approve", "price_cents": 1400})
    assert res.status_code == 422


def test_approve_lists_at_the_labs_price(client: TestClient, lab_token: str, noora_token: str) -> None:
    res = client.post(f"/api/lab/qc/{TOTE}", headers=auth(lab_token), json={"checklist": QC_ALL, "decision": "approve", "price_cents": 1400})
    assert res.status_code == 200, res.text
    listing = res.json()["listing"]
    assert listing["price_cents"] == 1400 and listing["category"] == "Bags" and listing["just_listed"]
    assert listing["made_by_label"] == "Made by Noora P." and listing["source_text"] == "a pair of jeans"
    assert any(r["id"] == listing["id"] for r in client.get("/api/listings").json())
    entry = mine(client, noora_token, TOTE)
    assert entry["status"] == "listed" and entry["price_cents"] == 1400
    assert entry["trail"][3]["at"] is not None
    # Approving again is a conflict.
    again = client.post(f"/api/lab/qc/{TOTE}", headers=auth(lab_token), json={"checklist": QC_ALL, "decision": "approve", "price_cents": 1400})
    assert again.status_code == 409


def test_lab_can_override_price_and_category(client: TestClient, lab_token: str) -> None:
    res = client.post(
        f"/api/lab/qc/{TOTE}",
        headers=auth(lab_token),
        json={"checklist": QC_ALL, "decision": "approve", "price_cents": 1600, "category": "Accessories"},
    )
    assert res.json()["listing"]["price_cents"] == 1600 and res.json()["listing"]["category"] == "Accessories"
    bad = client.post(f"/api/lab/qc/12", headers=auth(lab_token), json={"checklist": QC_ALL, "decision": "approve", "price_cents": 50})
    assert bad.status_code == 422


def test_return_needs_feedback_and_maker_resubmits(client: TestClient, lab_token: str, noora_token: str) -> None:
    no_text = client.post(f"/api/lab/qc/{TOTE}", headers=auth(lab_token), json={"checklist": QC_ALL, "decision": "return"})
    assert no_text.status_code == 422
    feedback = "The strap stitching is loose. Re-stitch both ends with back-stitches."
    res = client.post(
        f"/api/lab/qc/{TOTE}",
        headers=auth(lab_token),
        json={"checklist": QC_ALL | {"seams": False}, "decision": "return", "feedback": feedback},
    )
    assert res.status_code == 200 and res.json()["status"] == "returned"
    entry = mine(client, noora_token, TOTE)
    assert entry["status"] == "returned" and entry["feedback"] == feedback
    assert entry["trail"][2]["label"] == "Returned with feedback"
    assert TOTE not in {r["item_id"] for r in client.get("/api/lab/qc", headers=auth(lab_token)).json()}

    again = client.post(f"/api/items/{TOTE}/submit", headers=auth(noora_token))
    assert again.status_code == 200 and again.json()["status"] == "qc_waiting"
    qc = {r["item_id"]: r for r in client.get("/api/lab/qc", headers=auth(lab_token)).json()}
    assert qc[TOTE]["last_feedback"] == feedback


def test_refine_moves_to_lab_bench(client: TestClient, lab_token: str) -> None:
    res = client.post("/api/lab/qc/13", headers=auth(lab_token), json={"checklist": QC_ALL, "decision": "refine"})
    assert res.json()["status"] == "refine"
    qc = {r["item_id"]: r for r in client.get("/api/lab/qc", headers=auth(lab_token)).json()}
    assert qc[13]["status"] == "refine"


def test_only_maker_submits(client: TestClient, noora_token: str, elias_token: str) -> None:
    assert client.post(f"/api/items/{TOTE}/submit", headers=auth(elias_token)).status_code == 404
    assert client.post(f"/api/items/{TOTE}/submit", headers=auth(noora_token)).status_code == 409  # already in QC
