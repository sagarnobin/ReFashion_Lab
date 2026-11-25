"""Create the tables and restore the seed: `cd backend; poetry run python -m app.seed`."""

import sys

from sqlalchemy.engine import make_url
from sqlmodel import Session

from app.config import get_settings
from app.db import create_db, engine, rls_status
from app.seed.run import reset_and_seed
from app.services.storage import clear_uploads, get_store


def main() -> int:
    settings = get_settings()
    url = make_url(settings.db_url)
    where = url.database if settings.is_sqlite else f"{url.host}:{url.port}/{url.database}"
    print(f"Database: {url.get_backend_name()} {where}")  # host only, never credentials

    if not settings.is_sqlite:
        problems = settings.insecure_for_remote()
        if problems:
            print("Refusing to seed a remote database. Set these in .env first:")
            for p in problems:
                print(f"  - {p}")
            return 1

    create_db()
    with Session(engine) as session:
        counts = reset_and_seed(session)
    get_store().ensure_ready()
    clear_uploads()
    for table, n in counts.items():
        print(f"  {table:<15} {n}")

    status = rls_status(engine)
    if status:
        print(f"RLS on for {sum(status.values())}/{len(status)} tables")
        if not all(status.values()):
            return 1
    print("Seed done.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
