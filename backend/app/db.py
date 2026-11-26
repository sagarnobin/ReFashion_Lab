import logging
from collections.abc import Iterator

from sqlalchemy import Engine, inspect, text
from sqlmodel import Session, SQLModel, create_engine

from app import models  # noqa: F401  (registers the tables on SQLModel.metadata)
from app.config import get_settings

log = logging.getLogger("refashion.db")


def make_engine(url: str) -> Engine:
    if url.startswith("sqlite"):
        return create_engine(url, connect_args={"check_same_thread": False})
    return create_engine(url, pool_pre_ping=True, pool_size=5, max_overflow=5)


engine = make_engine(get_settings().db_url)


def table_names() -> list[str]:
    return [t.name for t in SQLModel.metadata.sorted_tables]


def enable_rls(conn) -> None:  # type: ignore[no-untyped-def]
    """Postgres only: RLS on with no policies, so Supabase's Data API exposes none of our rows.
    The backend connects as the table owner, which RLS does not restrict."""
    for name in table_names():
        conn.execute(text(f'ALTER TABLE "{name}" ENABLE ROW LEVEL SECURITY'))


def rls_status(eng: Engine) -> dict[str, bool]:
    if eng.dialect.name != "postgresql":
        return {}
    with eng.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT c.relname, c.relrowsecurity FROM pg_class c "
                "JOIN pg_namespace n ON n.oid = c.relnamespace "
                "WHERE n.nspname = current_schema() AND c.relname = ANY(:names)"
            ),
            {"names": table_names()},
        ).all()
    found = {name: bool(on) for name, on in rows}
    return {name: found.get(name, False) for name in table_names()}


# Columns added after a table first went live: create_all can't alter, so add them in place (never drop).
ADDED_COLUMNS: dict[str, list[tuple[str, str, bool]]] = {
    # table: [(column, SQL type, indexed)]
    "scans": [("inputs", "JSON", False), ("input_hash", "VARCHAR(64)", True)],
}


def ensure_columns(eng: Engine) -> list[str]:
    """Add any missing ADDED_COLUMNS. Safe to run on every start, on SQLite and Postgres."""
    added: list[str] = []
    insp = inspect(eng)
    with eng.begin() as conn:
        for table, cols in ADDED_COLUMNS.items():
            if not insp.has_table(table):
                continue
            have = {c["name"] for c in insp.get_columns(table)}
            for name, sql_type, indexed in cols:
                if name not in have:
                    conn.execute(text(f'ALTER TABLE "{table}" ADD COLUMN "{name}" {sql_type}'))
                    added.append(f"{table}.{name}")
                if indexed:
                    conn.execute(text(f'CREATE INDEX IF NOT EXISTS "ix_{table}_{name}" ON "{table}" ("{name}")'))
    if added:
        log.info("Added columns: %s", ", ".join(added))
    return added


def create_db(eng: Engine | None = None) -> None:
    eng = eng or engine
    SQLModel.metadata.create_all(eng)
    ensure_columns(eng)
    if eng.dialect.name == "postgresql":
        with eng.begin() as conn:
            enable_rls(conn)
        status = rls_status(eng)
        on = sum(status.values())
        log.info("RLS on for %d/%d tables", on, len(status))
        missing = [n for n, ok in status.items() if not ok]
        if missing:
            log.warning("RLS is OFF for: %s", ", ".join(missing))


def get_session() -> Iterator[Session]:
    with Session(engine) as session:
        yield session
