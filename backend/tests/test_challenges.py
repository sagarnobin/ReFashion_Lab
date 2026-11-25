from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.models import Challenge, Item
from tests.conftest import auth


def board(client: TestClient, token: str, query: str = "") -> dict[str, dict]:
    res = client.get(f"/api/challenges{query}", headers=auth(token))
    assert res.status_code == 200, res.text
    return {c["id"]: c for c in res.json()}


def test_board_shows_open_and_claimed_only(client: TestClient, noora_token: str) -> None:
    b = board(client, noora_token)
    assert set(b) == {"CH-031", "CH-030", "CH-028", "CH-027", "CH-025"}  # CH-022 is submitted
    assert b["CH-031"]["days_left"] == 12 and b["CH-031"]["est_earning_cents"] == 700
    assert b["CH-030"]["donor_name"] == "Mari S."


def test_board_filters(client: TestClient, noora_token: str) -> None:
    assert set(board(client, noora_token, "?level=Easy")) == {"CH-030", "CH-027", "CH-025"}
    assert set(board(client, noora_token, "?no_machine=true")) == {"CH-030", "CH-025"}


def test_claim_then_second_claim_conflicts(client: TestClient, noora_token: str, elias_token: str) -> None:
    res = client.post("/api/challenges/CH-031/claim", headers=auth(noora_token))
    assert res.status_code == 200, res.text
    assert res.json()["status"] == "claimed" and res.json()["claimed_by_me"] and res.json()["days_left"] == 14
    assert board(client, noora_token)["CH-031"]["claimed_by_me"] is True
    again = client.post("/api/challenges/CH-031/claim", headers=auth(elias_token))
    assert again.status_code == 409 and "already claimed" in again.json()["detail"]
    claims = client.get("/api/me/claims", headers=auth(noora_token)).json()
    assert {c["id"] for c in claims} == {"CH-031", "CH-022"}


def test_cannot_claim_garment_you_donated(client: TestClient, login) -> None:  # type: ignore[no-untyped-def]
    mari = login("mari@example.com", "test-member-pass")
    res = client.post("/api/challenges/CH-030/claim", headers=auth(mari))
    assert res.status_code == 409 and "donated" in res.json()["detail"]


def test_submit_claim_goes_to_qc(client: TestClient, noora_token: str, lab_token: str) -> None:
    client.post("/api/challenges/CH-031/claim", headers=auth(noora_token))
    res = client.post("/api/challenges/CH-031/submit", headers=auth(noora_token))
    assert res.status_code == 200, res.text
    assert res.json()["status"] == "qc_waiting" and res.json()["role"] == "maker"
    qc = client.get("/api/lab/qc", headers=auth(lab_token)).json()
    assert any(q["challenge_id"] == "CH-031" and q["maker_name"] == "Noora P." for q in qc)
    assert "CH-031" not in board(client, noora_token)


def test_only_claimant_can_submit(client: TestClient, noora_token: str, elias_token: str) -> None:
    client.post("/api/challenges/CH-031/claim", headers=auth(noora_token))
    assert client.post("/api/challenges/CH-031/submit", headers=auth(elias_token)).status_code == 404
    assert client.post("/api/challenges/CH-030/submit", headers=auth(elias_token)).status_code == 404


def test_expired_claim_goes_back_on_board(client: TestClient, session: Session, noora_token: str) -> None:
    client.post("/api/challenges/CH-031/claim", headers=auth(noora_token))
    ch = session.get(Challenge, "CH-031")
    ch.expires_at = datetime.now(UTC) - timedelta(minutes=1)  # type: ignore[union-attr]
    session.add(ch)
    session.commit()
    b = board(client, noora_token)
    assert b["CH-031"]["status"] == "open" and b["CH-031"]["claimed_by"] is None
    session.expire_all()
    assert session.get(Item, session.get(Challenge, "CH-031").item_id).maker_id is None  # type: ignore[union-attr]


def test_open_challenge_past_expiry_expires(client: TestClient, session: Session, noora_token: str) -> None:
    ch = session.get(Challenge, "CH-025")
    ch.expires_at = datetime.now(UTC) - timedelta(minutes=1)  # type: ignore[union-attr]
    session.add(ch)
    session.commit()
    assert "CH-025" not in board(client, noora_token)
    session.expire_all()
    assert session.get(Challenge, "CH-025").status == "expired"  # type: ignore[union-attr]


def test_lab_take_removes_from_board(client: TestClient, noora_token: str, lab_token: str, session: Session) -> None:
    res = client.post("/api/lab/challenges/CH-028/take", headers=auth(lab_token))
    assert res.status_code == 200 and res.json()["status"] == "lab"
    assert "CH-028" not in board(client, noora_token)
    item = session.get(Item, res.json()["item_id"])
    assert item.route == "lab" and item.maker_id is None  # type: ignore[union-attr]


def test_lab_withdraw_reopen_extend(client: TestClient, noora_token: str, lab_token: str) -> None:
    h = auth(lab_token)
    assert client.post("/api/lab/challenges/CH-027/withdraw", headers=h).json()["status"] == "withdrawn"
    assert "CH-027" not in board(client, noora_token)
    assert client.post("/api/lab/challenges/CH-027/withdraw", headers=h).status_code == 409
    reopened = client.post("/api/lab/challenges/CH-027/reopen", headers=h).json()
    assert reopened["status"] == "open" and reopened["days_left"] == 14
    assert client.post("/api/lab/challenges/CH-027/extend", headers=h).json()["days_left"] == 21
    assert client.post("/api/lab/challenges/CH-022/extend", headers=h).status_code == 409  # submitted


def test_lab_challenge_list_filter(client: TestClient, lab_token: str) -> None:
    rows = client.get("/api/lab/challenges?status=submitted", headers=auth(lab_token)).json()
    assert [r["id"] for r in rows] == ["CH-022"]
    assert len(client.get("/api/lab/challenges", headers=auth(lab_token)).json()) == 6
