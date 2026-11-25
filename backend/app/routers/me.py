from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import or_
from sqlmodel import Session, col, select

from app.deps import CurrentUser, SessionDep
from app.models import Item, User
from app.schemas import ItemOut

router = APIRouter(prefix="/api/me", tags=["me"])


def owned_items_query(user: User):  # type: ignore[no-untyped-def]
    """Items the member made or donated. Every member query starts from this filter."""
    return select(Item).where(or_(Item.maker_id == user.id, Item.donor_id == user.id))


def get_owned_item(session: Session, user: User, item_id: int) -> Item:
    """Another member's item → 404, so we don't reveal that it exists."""
    item = session.exec(owned_items_query(user).where(Item.id == item_id)).first()
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Item not found")
    return item


@router.get("/items", response_model=list[ItemOut])
def my_items(
    user: CurrentUser, session: SessionDep, limit: Annotated[int, Query(ge=1, le=100)] = 50
) -> list[Item]:
    q = owned_items_query(user).order_by(col(Item.updated_at).desc(), col(Item.id).desc()).limit(limit)
    return list(session.exec(q).all())


@router.get("/items/{item_id}", response_model=ItemOut)
def my_item(item_id: int, user: CurrentUser, session: SessionDep) -> Item:
    return get_owned_item(session, user, item_id)
