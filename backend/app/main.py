import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.db import create_db
from app.routers import auth, challenges, files, garments, guide, items, lab, listings, me, orders
from app.rulebook import get_rulebook
from app.services.storage import StorageError, get_store

logging.basicConfig(level=logging.INFO, format="%(levelname)s:     %(name)s: %(message)s")
log = logging.getLogger("refashion")
logging.getLogger("httpx").setLevel(logging.WARNING)  # don't log every Storage request URL

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    rb = get_rulebook()  # a broken rulebook file stops startup with the file and key
    log.info("Rulebook %s: %d projects, %d step tags", rb.version, len(rb.projects), len(rb.tags))
    create_db()
    try:
        get_store().ensure_ready()
        log.info("Photo store: %s", "Supabase Storage" if settings.use_supabase_storage else "local folder")
    except (StorageError, httpx.HTTPError) as exc:
        # The rest of the app still works; uploads answer 503 until storage is back.
        log.warning("Photo store not ready: %s", exc)
    yield


app = FastAPI(title="ReFashion Lab API", version="0.2.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", tags=["health"])
def health() -> dict[str, str]:
    return {"status": "ok"}


for r in (auth, me, garments, guide, items, challenges, listings, orders, lab, files):
    app.include_router(r.router)
