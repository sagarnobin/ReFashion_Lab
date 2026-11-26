from typing import Literal

from fastapi import APIRouter
from sqlmodel import col, select

from app.deps import SessionDep
from app.enums import ListingStatus
from app.models import Item, Listing
from app.schemas import ListingOut
from app.views import listing_out

router = APIRouter(prefix="/api/listings", tags=["marketplace"])


@router.get("", response_model=list[ListingOut])
def marketplace(
    session: SessionDep,
    made_by: Literal["lab", "makers"] | None = None,
    category: Literal["Bags", "Home", "Accessories", "Clothing"] | None = None,
) -> list[ListingOut]:
    """Public: live listings only, newest first. No sign-in needed."""
    q = select(Listing).join(Item, col(Item.id) == col(Listing.item_id)).where(Listing.status == ListingStatus.live)
    if made_by == "lab":
        q = q.where(col(Item.maker_id).is_(None))
    elif made_by == "makers":
        q = q.where(col(Item.maker_id).is_not(None))
    if category:
        q = q.where(Listing.category == category)
    return [listing_out(session, lst) for lst in session.exec(q.order_by(col(Listing.listed_at).desc())).all()]
