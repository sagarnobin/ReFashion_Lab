"""Postgres-specific DDL, checked without a real Postgres (tests never touch Supabase)."""

from sqlalchemy import create_mock_engine
from sqlalchemy.dialects import postgresql
from sqlmodel import SQLModel

from app.db import enable_rls, table_names

EXPECTED_TABLES = {
    "users", "garments", "scans", "items", "guides", "step_progress", "drop_offs", "challenges",
    "qc_reviews", "listings", "orders", "order_lines", "ledger_entries", "payouts",
}  # fmt: skip


class RecordingConn:
    def __init__(self) -> None:
        self.sql: list[str] = []

    def execute(self, stmt, *args, **kwargs):  # type: ignore[no-untyped-def]
        self.sql.append(str(stmt))


def test_all_fourteen_tables_exist() -> None:
    assert set(table_names()) == EXPECTED_TABLES


def test_enable_rls_covers_every_table() -> None:
    conn = RecordingConn()
    enable_rls(conn)
    assert sorted(conn.sql) == sorted(f'ALTER TABLE "{t}" ENABLE ROW LEVEL SECURITY' for t in EXPECTED_TABLES)


def test_postgres_ddl_has_no_native_enum_types() -> None:
    ddl: list[str] = []
    mock = create_mock_engine(
        "postgresql+psycopg://", lambda sql, *a, **k: ddl.append(str(sql.compile(dialect=postgresql.dialect())))
    )
    SQLModel.metadata.create_all(mock, checkfirst=False)
    joined = "\n".join(ddl)
    assert "CREATE TYPE" not in joined  # enums are VARCHAR, so the same models work on SQLite
    assert joined.count("CREATE TABLE") == len(EXPECTED_TABLES)
    assert "JSON" in joined
