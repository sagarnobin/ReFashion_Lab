"""Tests always run on a temporary SQLite file — never on Supabase.

Env vars are set before the app is imported; they win over the repo-root .env.
"""

import os
import tempfile
from collections.abc import Callable, Iterator
from pathlib import Path

_TMP = Path(tempfile.mkdtemp(prefix="refashion-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'test.db').as_posix()}"
os.environ["JWT_SECRET"] = "test-only-secret-" + "x" * 40
os.environ["ADMIN_EMAIL"] = "lab@test.example"
os.environ["ADMIN_PASSWORD"] = "test-admin-pass"
os.environ["SEED_MEMBER_PASSWORD"] = "test-member-pass"
# No real AI calls in tests: provider HTTP is mocked where a test needs it.
os.environ["GEMINI_API_KEY"] = ""
os.environ["GROQ_API_KEY"] = ""
os.environ["GUIDE_MODELS"] = "gemini:gemini-3.5-flash-lite,gemini:gemma-test,groq:openai/gpt-oss-120b"
# Photos go to a temp folder, never to Supabase Storage.
os.environ["SUPABASE_URL"] = ""
os.environ["PHOTO_DIR"] = str(_TMP / "uploads")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlmodel import Session  # noqa: E402

from app.config import get_settings  # noqa: E402

get_settings.cache_clear()

from app.db import create_db, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.seed.run import reset_and_seed  # noqa: E402

assert engine.url.get_backend_name() == "sqlite", "tests must never touch a remote database"
assert not get_settings().use_supabase_storage, "tests must never touch Supabase Storage"

ADMIN_EMAIL = os.environ["ADMIN_EMAIL"]
ADMIN_PASSWORD = os.environ["ADMIN_PASSWORD"]
MEMBER_PASSWORD = os.environ["SEED_MEMBER_PASSWORD"]
NOORA_EMAIL = "noora@example.com"
ELIAS_EMAIL = "elias@example.com"

create_db()


@pytest.fixture(autouse=True)
def fresh_seed() -> None:
    from app.routers.guide import _last_model_call

    _last_model_call.clear()  # the guide throttle is per process
    with Session(engine) as session:
        reset_and_seed(session)


@pytest.fixture
def session() -> Iterator[Session]:
    with Session(engine) as s:
        yield s


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


@pytest.fixture
def login(client: TestClient) -> Callable[..., str]:
    def _login(email: str, password: str, as_role: str = "member") -> str:
        res = client.post("/api/auth/login", json={"email": email, "password": password, "as_role": as_role})
        assert res.status_code == 200, res.text
        return res.json()["access_token"]

    return _login


@pytest.fixture
def noora_token(login: Callable[..., str]) -> str:
    return login(NOORA_EMAIL, MEMBER_PASSWORD)


@pytest.fixture
def lab_token(login: Callable[..., str]) -> str:
    return login(ADMIN_EMAIL, ADMIN_PASSWORD, "lab")


@pytest.fixture
def elias_token(login: Callable[..., str]) -> str:
    return login(ELIAS_EMAIL, MEMBER_PASSWORD)


@pytest.fixture
def aino_token(login: Callable[..., str]) -> str:
    return login("aino@example.com", MEMBER_PASSWORD)


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


JPEG = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00" + b"\x00" * 200
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 200


def upload(client: TestClient, token: str, photo: bytes = JPEG, **fields: object):  # type: ignore[no-untyped-def]
    data = {"type": "Jeans", "fabric": "Denim", "size": "32", "issues": ["Hole or tear"], "where": ["Knees / lower legs"], "note": "Hole at the left knee"} | fields
    return client.post(
        "/api/garments", headers=auth(token), data=data, files={"photo": ("jeans.jpg", photo, "image/jpeg")}
    )


QC_ALL = {"seams": True, "threads": True, "matches_guide": True, "clean_safe": True}
