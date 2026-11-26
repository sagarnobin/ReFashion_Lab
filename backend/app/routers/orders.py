from fastapi import APIRouter, status

from app.deps import NoPrice, MemberUser, SessionDep
from app.schemas import OrderIn, OrderOut
from app.services.lifecycle import sell_listings, unprocessable
from app.views import order_out

router = APIRouter(prefix="/api/orders", tags=["checkout"])


@router.post("", response_model=OrderOut, status_code=status.HTTP_201_CREATED, dependencies=[NoPrice])
def checkout(body: OrderIn, user: MemberUser, session: SessionDep) -> OrderOut:
    """Pay now (simulated, no gateway): the order is paid, listings are sold, split rows are written."""
    if len(set(body.listing_ids)) != len(body.listing_ids):
        raise unprocessable("The cart has the same piece twice")
    return order_out(session, sell_listings(session, user, body.listing_ids, body.delivery))
