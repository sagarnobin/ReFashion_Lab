from fastapi import APIRouter, HTTPException, status
from fastapi.responses import FileResponse

from app.services.photos import sniff
from app.services.storage import LocalStore, StorageError, get_store

router = APIRouter(prefix="/api/files", tags=["files"])


@router.get("/{path:path}", include_in_schema=False)
def local_photo(path: str, exp: int, sig: str) -> FileResponse:
    """Local photo store only (booth / offline). The link is signed and expires after an hour."""
    store = get_store()
    if not isinstance(store, LocalStore) or not store.verify(path, exp, sig):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    try:
        full = store.file_path(path)
    except StorageError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found") from None
    if not full.is_file():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    kind = sniff(full.read_bytes()[:16])
    return FileResponse(
        full,
        media_type=kind[0] if kind else "application/octet-stream",
        headers={"Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff"},
    )
