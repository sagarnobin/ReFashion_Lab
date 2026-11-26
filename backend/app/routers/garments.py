import logging
from typing import Annotated

import httpx
from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status

from app.deps import NoPrice, CurrentUser, MemberUser, SessionDep
from app.enums import Role
from app.models import Garment
from app.schemas import GarmentOut
from app.services.ids import next_garment_id, with_retry
from app.services.photos import read_photo
from app.services.storage import StorageError, get_store
from app.views import garment_out

log = logging.getLogger("refashion.garments")
router = APIRouter(prefix="/api/garments", tags=["garments"])

Short = Annotated[str, Form(max_length=40)]


@router.post("", response_model=GarmentOut, status_code=status.HTTP_201_CREATED, dependencies=[NoPrice])
async def create_garment(
    user: MemberUser,
    session: SessionDep,
    photo: Annotated[UploadFile, File(description="The whole garment laid flat (JPEG, PNG or WebP, ≤ 5 MB)")],
    type: Short,
    closeup: Annotated[UploadFile | None, File(description="Optional close-up of the damage")] = None,
    fabric: Annotated[str | None, Form(max_length=40)] = None,
    size: Annotated[str | None, Form(max_length=20)] = None,
    issues: Annotated[list[str], Form(max_length=10)] = [],  # noqa: B006
    where: Annotated[list[str], Form(max_length=10)] = [],  # noqa: B006
    condition: Annotated[str | None, Form(max_length=20)] = None,
    damage_size: Annotated[str | None, Form(max_length=40)] = None,
    note: Annotated[str, Form(max_length=200)] = "",
) -> GarmentOut:
    """Home: one upload for all three routes. The route is chosen next (POST /api/items)."""
    main = await read_photo(photo, "photo")
    close = await read_photo(closeup, "close-up") if closeup is not None and closeup.filename else None
    store = get_store()

    def attempt() -> Garment:
        gid = next_garment_id(session)
        main_path = f"garments/{gid}/main.{main[2]}"
        photos: dict[str, str] = {}
        try:
            store.put(main_path, main[0], main[1])
            if close:
                photos["closeup"] = f"garments/{gid}/closeup.{close[2]}"
                store.put(photos["closeup"], close[0], close[1])
        except (StorageError, httpx.HTTPError) as exc:
            log.warning("Photo upload failed: %s", exc)
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Photo storage is not answering. Try again") from None
        garment = Garment(
            id=gid,
            owner_id=user.id,  # type: ignore[arg-type]
            type=type.strip(),
            fabric=(fabric or "").strip() or None,
            size=(size or "").strip() or None,
            issues=[i.strip()[:40] for i in issues if i.strip()],
            description=note.strip(),
            photo_path=main_path,
            profile={
                "where": [w.strip()[:40] for w in where if w.strip()],
                "condition": (condition or "").strip() or None,
                "damage_size": (damage_size or "").strip() or None,
                "photos": photos,
            },
        )
        session.add(garment)
        session.commit()
        session.refresh(garment)
        return garment

    return garment_out(with_retry(session, attempt))


@router.get("/{garment_id}", response_model=GarmentOut)
def get_garment(garment_id: str, user: CurrentUser, session: SessionDep) -> GarmentOut:
    garment = session.get(Garment, garment_id)
    if garment is None or (user.role != Role.lab and garment.owner_id != user.id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Garment not found")
    return garment_out(garment)
