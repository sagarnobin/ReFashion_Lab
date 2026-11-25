from app.config import Settings

POOLER = "postgresql://postgres.abcdefghij0123456789:pw@aws-0-eu-central-1.pooler.supabase.com:5432/postgres"


def make(**kw: str) -> Settings:
    return Settings(_env_file=None, **kw)  # type: ignore[call-arg]


def test_storage_url_derived_from_pooler_username() -> None:
    s = make(database_url=POOLER, supabase_service_key="sb_secret_x")
    assert s.storage_url == "https://abcdefghij0123456789.supabase.co"
    assert s.use_supabase_storage


def test_explicit_supabase_url_wins() -> None:
    s = make(database_url=POOLER, supabase_url="https://other.supabase.co", supabase_service_key="k")
    assert s.storage_url == "https://other.supabase.co"


def test_no_storage_without_key_or_supabase_db() -> None:
    assert not make(database_url=POOLER).use_supabase_storage
    assert make(database_url="sqlite:///x.db", supabase_service_key="k").storage_url == ""
    assert make(database_url="postgresql://me:pw@localhost:5432/db", supabase_service_key="k").storage_url == ""
