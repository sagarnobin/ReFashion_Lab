"""Role-based access, as listed in design/tech-design.md (Role-based access, point 5)."""

from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app
from app.security import create_token
from app.seed import data as d
from tests.conftest import auth

# Every Lab route in the public API schema, so a new Lab route is covered without editing this file.
LAB_ROUTES = [
    (method.upper(), path)
    for path, ops in app.openapi()["paths"].items()
    if path.startswith("/api/lab")
    for method in sorted(ops)
]


PUBLIC = ("/api/health", "/api/auth/login", "/api/auth/register", "/api/listings")
MEMBER_ROUTES = [
    (method.upper(), path)
    for path, ops in app.openapi()["paths"].items()
    if not path.startswith("/api/lab") and path not in PUBLIC
    for method in sorted(ops)
]


def test_public_routes_are_only_these() -> None:
    assert {p for _, p in MEMBER_ROUTES} | set(PUBLIC) | {p for _, p in LAB_ROUTES} == set(app.openapi()["paths"])
    assert len(MEMBER_ROUTES) >= 14


@pytest.mark.parametrize(("method", "path"), MEMBER_ROUTES)
def test_signed_out_gets_401_on_every_member_route(client: TestClient, method: str, path: str) -> None:
    assert client.request(method, _fill(path), json={}).status_code == 401


def _fill(path: str) -> str:
    return path.replace("{", "").replace("}", "")  # any value: the guard runs before the handler


def test_there_are_lab_routes_to_check() -> None:
    assert ("POST", "/api/lab/reset") in LAB_ROUTES


@pytest.mark.parametrize(("method", "path"), LAB_ROUTES)
def test_member_gets_403_on_every_lab_route(client: TestClient, noora_token: str, method: str, path: str) -> None:
    res = client.request(method, _fill(path), headers=auth(noora_token), json={})
    assert res.status_code == 403


@pytest.mark.parametrize(("method", "path"), LAB_ROUTES)
def test_signed_out_gets_401_on_every_lab_route(client: TestClient, method: str, path: str) -> None:
    assert client.request(method, _fill(path), json={}).status_code == 401


def test_missing_token_gets_401(client: TestClient) -> None:
    res = client.get("/api/auth/me")
    assert res.status_code == 401
    assert res.headers["www-authenticate"] == "Bearer"


def test_invalid_token_gets_401(client: TestClient) -> None:
    assert client.get("/api/auth/me", headers=auth("not-a-jwt")).status_code == 401
    forged = jwt.encode(
        {"sub": "1", "role": "lab", "iat": int(datetime.now(UTC).timestamp()), "exp": 9999999999},
        "some-other-secret-that-is-long-enough-123",
        algorithm="HS256",
    )
    assert client.get("/api/auth/me", headers=auth(forged)).status_code == 401


def test_expired_token_gets_401(client: TestClient) -> None:
    issued = datetime.now(UTC) - timedelta(hours=get_settings().jwt_ttl_hours, minutes=1)
    token = create_token(d.NOORA, "member", now=issued)
    res = client.get("/api/auth/me", headers=auth(token))
    assert res.status_code == 401
    assert "expired" in res.json()["detail"]


def test_token_lifetime_is_12_hours() -> None:
    token = create_token(d.NOORA, "member")
    payload = jwt.decode(token, options={"verify_signature": False})
    assert payload["exp"] - payload["iat"] == 12 * 3600
    assert payload["sub"] == str(d.NOORA) and payload["role"] == "member"


def test_token_with_wrong_role_claim_gets_401(client: TestClient) -> None:
    token = create_token(d.NOORA, "lab")  # validly signed, but Noora is not lab in the database
    assert client.get("/api/auth/me", headers=auth(token)).status_code == 401
    assert client.post("/api/lab/reset", headers=auth(token)).status_code == 401


def test_member_sees_own_items(client: TestClient, noora_token: str) -> None:
    res = client.get("/api/me/items", headers=auth(noora_token))
    assert res.status_code == 200
    items = res.json()
    assert items, "Noora has seeded items"
    assert all(d.NOORA in (i["maker_id"], i["donor_id"]) for i in items)
    assert {"RF-0157", "RF-0161", "RF-0150"} <= {i["garment_id"] for i in items}
    assert client.get("/api/me/items/15", headers=auth(noora_token)).status_code == 200


def test_member_gets_404_on_another_members_item(client: TestClient, noora_token: str) -> None:
    elias_item = 12  # RF-0158, made and donated by Elias
    assert client.get(f"/api/me/items/{elias_item}", headers=auth(noora_token)).status_code == 404
    assert client.get("/api/me/items/99999", headers=auth(noora_token)).status_code == 404


def test_limit_on_my_items(client: TestClient, noora_token: str) -> None:
    res = client.get("/api/me/items?limit=3", headers=auth(noora_token))
    assert len(res.json()) == 3
