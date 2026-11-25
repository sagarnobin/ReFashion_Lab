from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.models import User
from tests.conftest import ADMIN_EMAIL, ADMIN_PASSWORD, MEMBER_PASSWORD, NOORA_EMAIL, auth


def register(client: TestClient, **body: object):  # type: ignore[no-untyped-def]
    payload = {"name": "Test Person", "email": "test@example.com", "password": "long-enough"} | body
    return client.post("/api/auth/register", json=payload)


def test_register_creates_member_and_returns_token(client: TestClient, session: Session) -> None:
    res = register(client)
    assert res.status_code == 201
    body = res.json()
    assert body["user"]["role"] == "member"
    assert body["expires_in"] == 12 * 3600
    me = client.get("/api/auth/me", headers=auth(body["access_token"]))
    assert me.json() == {"id": body["user"]["id"], "name": "Test Person", "role": "member"}


def test_register_never_creates_lab_user(client: TestClient, session: Session) -> None:
    res = register(client, email="sneaky@example.com", role="lab", as_role="lab")
    assert res.status_code == 201
    assert res.json()["user"]["role"] == "member"
    user = session.exec(select(User).where(User.email == "sneaky@example.com")).one()
    assert user.role == "member"
    labs = session.exec(select(User).where(User.role == "lab")).all()
    assert [u.email for u in labs] == [ADMIN_EMAIL]


def test_register_lowercases_email_and_rejects_duplicates(client: TestClient) -> None:
    assert register(client, email="  Mixed.Case@Example.COM ").status_code == 201
    dup = register(client, email="mixed.case@example.com")
    assert dup.status_code == 409
    assert register(client, email=NOORA_EMAIL.upper()).status_code == 409


def test_register_validates_input(client: TestClient) -> None:
    assert register(client, password="short").status_code == 422
    assert register(client, password="x" * 73).status_code == 422
    assert register(client, email="not-an-email").status_code == 422
    assert register(client, name="   ").status_code == 422


def test_password_is_hashed(client: TestClient, session: Session) -> None:
    register(client)
    user = session.exec(select(User).where(User.email == "test@example.com")).one()
    assert user.password_hash != "long-enough"
    assert user.password_hash.startswith("$2")


def test_login_member(client: TestClient) -> None:
    res = client.post("/api/auth/login", json={"email": NOORA_EMAIL, "password": MEMBER_PASSWORD})
    assert res.status_code == 200
    assert res.json()["user"] == {"id": 2, "name": "Noora P.", "role": "member"}


def test_login_wrong_password_or_email(client: TestClient) -> None:
    for email, pw in [(NOORA_EMAIL, "wrong-password"), ("nobody@example.com", MEMBER_PASSWORD)]:
        res = client.post("/api/auth/login", json={"email": email, "password": pw})
        assert res.status_code == 401
        assert res.json()["detail"] == "Email or password is wrong"


def test_member_on_lab_tab_is_rejected(client: TestClient) -> None:
    res = client.post("/api/auth/login", json={"email": NOORA_EMAIL, "password": MEMBER_PASSWORD, "as_role": "lab"})
    assert res.status_code == 403
    assert res.json()["detail"] == "This account isn't a Lab staff account"


def test_lab_admin_logs_in_on_either_tab(client: TestClient) -> None:
    for tab in ("lab", "member"):
        res = client.post("/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD, "as_role": tab})
        assert res.status_code == 200
        assert res.json()["user"] == {"id": 1, "name": "Lab desk", "role": "lab"}
