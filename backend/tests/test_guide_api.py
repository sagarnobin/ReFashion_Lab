"""Route A over HTTP: options, start a guide, steps, result photo, finish. No keys in tests → rulebook source."""

from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.models import Item, StepProgress
from tests.conftest import JPEG, QC_ALL, auth, upload

ANSWERS = {"goal": "bag_accessory", "tools": ["scissors", "needle_thread"], "skill": "some", "time": "afternoon"}


def new_jeans(client: TestClient, token: str) -> str:
    res = upload(
        client,
        token,
        type="Jeans",
        fabric="Denim",
        size="Adult L–XL",
        condition="Damaged",
        issues=["Hole or tear"],
        where=["Knees / lower legs"],
        damage_size="Large or torn apart",
    )
    assert res.status_code == 201, res.text
    g = res.json()
    assert (g["condition"], g["damage_size"]) == ("Damaged", "Large or torn apart")
    return g["id"]


def options(client: TestClient, token: str, gid: str, answers: dict = ANSWERS):  # type: ignore[no-untyped-def]
    return client.post(f"/api/garments/{gid}/guide-options", headers=auth(token), json=answers)


def start(client: TestClient, token: str, gid: str, scan_id: int, index: int = 0) -> int:
    res = client.post(
        "/api/items",
        headers=auth(token),
        json={"garment_id": gid, "route": "diy", "scan_id": scan_id, "option_index": index},
    )
    assert res.status_code == 201, res.text
    return res.json()["item_id"]


def test_options_without_keys_come_from_the_rulebook(client: TestClient, noora_token: str) -> None:
    gid = new_jeans(client, noora_token)
    res = options(client, noora_token, gid)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["source"] == "rulebook" and body["rulebook_version"] == "v1"
    assert body["approach"] == "repurpose" and body["fabric_notes"] == "denim · heavy, frays"
    [opt] = body["options"]
    assert opt["label"] == "lab_verified" and opt["label_text"] == "Lab-verified"
    assert all(s["picture"] and s["safety"] for s in opt["steps"])


def test_answers_are_remembered_per_member(client: TestClient, noora_token: str, elias_token: str) -> None:
    gid = new_jeans(client, noora_token)
    options(client, noora_token, gid)
    got = client.get("/api/me/route-a-answers", headers=auth(noora_token)).json()
    assert got == ANSWERS | {"tools": ANSWERS["tools"]}
    assert client.get("/api/me/route-a-answers", headers=auth(elias_token)).json() is None


def test_options_are_owner_only_and_validated(client: TestClient, noora_token: str, elias_token: str) -> None:
    gid = new_jeans(client, noora_token)
    assert options(client, elias_token, gid).status_code == 404
    assert options(client, noora_token, gid, ANSWERS | {"goal": "rocket"}).status_code == 422
    assert options(client, noora_token, gid, ANSWERS | {"tools": []}).status_code == 422
    assert options(client, noora_token, gid, ANSWERS | {"price_cents": 1}).status_code == 422


def test_repeat_request_is_a_cache_hit_and_not_throttled(client: TestClient, noora_token: str) -> None:
    gid = new_jeans(client, noora_token)
    first = options(client, noora_token, gid).json()
    again = options(client, noora_token, gid)
    assert again.status_code == 200 and again.json()["source"] == "cache"
    assert again.json()["options"] == first["options"]


def test_new_answers_within_five_seconds_are_throttled(client: TestClient, noora_token: str) -> None:
    gid = new_jeans(client, noora_token)
    assert options(client, noora_token, gid).status_code == 200
    res = options(client, noora_token, gid, ANSWERS | {"time": "weekend"})
    assert res.status_code == 429


def test_start_takes_the_option_from_the_server_log(client: TestClient, noora_token: str, session: Session) -> None:
    gid = new_jeans(client, noora_token)
    scan_id = options(client, noora_token, gid).json()["scan_id"]
    bad = client.post(
        "/api/items",
        headers=auth(noora_token),
        json={"garment_id": gid, "route": "diy", "scan_id": scan_id, "option_index": 2},
    )
    assert bad.status_code == 422
    sneaky = client.post(
        "/api/items",
        headers=auth(noora_token),
        json={"garment_id": gid, "route": "diy", "scan_id": scan_id, "option_index": 0, "steps": []},
    )
    assert sneaky.status_code == 422  # no client-supplied guide content
    item_id = start(client, noora_token, gid, scan_id)
    item = session.get(Item, item_id)
    assert item is not None and item.route == "diy" and item.maker_id == item.donor_id == 2
    guide = client.get(f"/api/items/{item_id}/guide", headers=auth(noora_token)).json()
    assert guide["label"] == "lab_verified" and guide["current"] == 1 and guide["done"] == []
    # One route per garment.
    assert client.post("/api/items", headers=auth(noora_token), json={"garment_id": gid, "route": "lab"}).status_code == 409


def test_scan_of_another_garment_is_refused(client: TestClient, noora_token: str) -> None:
    g1, g2 = new_jeans(client, noora_token), new_jeans(client, noora_token)
    scan1 = options(client, noora_token, g1).json()["scan_id"]
    res = client.post(
        "/api/items", headers=auth(noora_token), json={"garment_id": g2, "route": "diy", "scan_id": scan1, "option_index": 0}
    )
    assert res.status_code == 404


def test_steps_done_undo_and_finish_sell(client: TestClient, noora_token: str, lab_token: str, session: Session) -> None:
    gid = new_jeans(client, noora_token)
    item_id = start(client, noora_token, gid, options(client, noora_token, gid).json()["scan_id"])
    h = auth(noora_token)
    total = len(client.get(f"/api/items/{item_id}/guide", headers=h).json()["steps"])

    state = client.post(f"/api/items/{item_id}/steps/1/done", headers=h).json()
    assert state["done"] == [1] and state["current"] == 2
    state = client.delete(f"/api/items/{item_id}/steps/1/done", headers=h).json()
    assert state["done"] == [] and state["current"] == 1
    assert client.post(f"/api/items/{item_id}/steps/{total + 1}/done", headers=h).status_code == 404

    early = client.post(f"/api/items/{item_id}/finish", headers=h, json={"choice": "sell"})
    assert early.status_code == 409 and f"{total} steps left" in early.json()["detail"]

    for n in range(1, total + 1):
        client.post(f"/api/items/{item_id}/steps/{n}/done", headers=h)
    state = client.get(f"/api/items/{item_id}/guide", headers=h).json()
    assert state["finished"] and state["current"] == total + 1

    sold = client.post(f"/api/items/{item_id}/finish", headers=h, json={"choice": "sell"})
    assert sold.status_code == 200 and sold.json()["status"] == "qc_waiting"
    qc = {r["item_id"]: r for r in client.get("/api/lab/qc", headers=auth(lab_token)).json()}
    assert qc[item_id]["route_text"] == "Made it yourself"
    # Done steps can't change once it's with the Lab.
    assert client.post(f"/api/items/{item_id}/steps/1/done", headers=h).status_code == 409
    # Approve at the rulebook's suggestion.
    approve = client.post(
        f"/api/lab/qc/{item_id}",
        headers=auth(lab_token),
        json={"checklist": QC_ALL, "decision": "approve", "price_cents": qc[item_id]["suggested_price_cents"]},
    )
    assert approve.status_code == 200


def test_result_photo_shows_in_qc(client: TestClient, noora_token: str, lab_token: str) -> None:
    gid = new_jeans(client, noora_token)
    item_id = start(client, noora_token, gid, options(client, noora_token, gid).json()["scan_id"])
    h = auth(noora_token)
    res = client.post(
        f"/api/items/{item_id}/result-photo", headers=h, files={"photo": ("tote.jpg", JPEG, "image/jpeg")}
    )
    assert res.status_code == 200 and res.json()["result_photo_url"]
    assert client.get(res.json()["result_photo_url"]).content == JPEG
    total = len(res.json()["steps"])
    for n in range(1, total + 1):
        client.post(f"/api/items/{item_id}/steps/{n}/done", headers=h)
    client.post(f"/api/items/{item_id}/finish", headers=h, json={"choice": "sell"})
    qc = {r["item_id"]: r for r in client.get("/api/lab/qc", headers=auth(lab_token)).json()}
    assert "result" in qc[item_id]["photo_url"]
    bad = client.post(
        f"/api/items/{item_id}/result-photo", headers=h, files={"photo": ("x.pdf", b"%PDF-1.7", "application/pdf")}
    )
    assert bad.status_code in (409, 422)


def test_keep_it(client: TestClient, noora_token: str) -> None:
    gid = new_jeans(client, noora_token)
    item_id = start(client, noora_token, gid, options(client, noora_token, gid).json()["scan_id"])
    res = client.post(f"/api/items/{item_id}/finish", headers=auth(noora_token), json={"choice": "keep"})
    assert res.status_code == 200 and res.json()["kept"] is True and res.json()["status"] == "making"
    assert client.get(f"/api/items/{item_id}/guide", headers=auth(noora_token)).json()["kept"] is True


def test_guide_is_owner_only(client: TestClient, noora_token: str, elias_token: str) -> None:
    gid = new_jeans(client, noora_token)
    item_id = start(client, noora_token, gid, options(client, noora_token, gid).json()["scan_id"])
    e = auth(elias_token)
    assert client.get(f"/api/items/{item_id}/guide", headers=e).status_code == 404
    assert client.post(f"/api/items/{item_id}/steps/1/done", headers=e).status_code == 404
    assert client.post(f"/api/items/{item_id}/finish", headers=e, json={"choice": "keep"}).status_code == 404


def test_seeded_guide_for_rf_0157(client: TestClient, noora_token: str, session: Session) -> None:
    g = client.get("/api/items/15/guide", headers=auth(noora_token)).json()
    assert g["title"] == "Jeans-leg tote, hand-sewn" and g["label"] == "lab_verified"
    assert g["done"] == [1, 2] and g["current"] == 3 and len(g["steps"]) == 7
    assert g["steps"][1]["picture"] == "mark-line"
    assert g["steps"][1]["note"].startswith("Mark both legs a finger-width above the tear")
    assert len(session.exec(select(StepProgress).where(StepProgress.item_id == 15)).all()) == 2


def test_seeded_projects_exist_in_the_rulebook(session: Session) -> None:
    from app.rulebook import get_rulebook

    keys = set(get_rulebook().projects)
    used = {i.project_id for i in session.exec(select(Item)).all() if i.project_id}
    assert used <= keys, used - keys


def test_qc_suggestion_comes_from_projects_json(client: TestClient, lab_token: str) -> None:
    qc = {r["garment_id"]: r for r in client.get("/api/lab/qc", headers=auth(lab_token)).json()}
    assert qc["RF-0161"]["suggested_price_cents"] == 1400  # tote €12–16
    assert qc["RF-0158"]["suggested_price_cents"] == 1200  # cushion €10–14
    assert qc["RF-0158"]["suggested_category"] == "Home"


def test_ensure_columns_adds_missing_then_does_nothing(tmp_path) -> None:  # type: ignore[no-untyped-def]
    from sqlalchemy import create_engine, inspect, text

    from app.db import engine, ensure_columns

    assert ensure_columns(engine) == []  # the test DB is already current

    # An old scans table, as live on Supabase before M2 (no inputs / input_hash).
    old = create_engine(f"sqlite:///{(tmp_path / 'old.db').as_posix()}")
    with old.begin() as conn:
        conn.execute(text("CREATE TABLE scans (id INTEGER PRIMARY KEY, garment_id VARCHAR, image_hash VARCHAR(64))"))
        conn.execute(text("INSERT INTO scans (id, garment_id) VALUES (1, 'RF-0001')"))
    assert ensure_columns(old) == ["scans.inputs", "scans.input_hash"]
    assert ensure_columns(old) == []
    cols = {c["name"] for c in inspect(old).get_columns("scans")}
    assert {"inputs", "input_hash", "image_hash"} <= cols  # nothing dropped
    with old.connect() as conn:
        assert conn.execute(text("SELECT COUNT(*) FROM scans")).scalar() == 1  # rows kept
