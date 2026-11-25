"""Human-facing ids: RF-0162, CH-033, OR-2041, and 4-character drop-off codes.

Ids are max + 1. Two requests at the same moment can pick the same id; callers insert inside
`with_retry`, which tries again on the unique-key clash.
"""

import secrets
from collections.abc import Callable
from typing import TypeVar

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from app.models import Challenge, DropOff, Garment, Order

T = TypeVar("T")

# No 0/O or 1/I, so a code read aloud at the desk can't be misheard.
CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"


def _next(existing: list[str], prefix: str, width: int, floor: int = 0) -> str:
    nums = [int(x[len(prefix) :]) for x in existing if x.startswith(prefix) and x[len(prefix) :].isdigit()]
    return f"{prefix}{max(nums + [floor]) + 1:0{width}d}"


def next_garment_id(session: Session) -> str:
    return _next(list(session.exec(select(Garment.id)).all()), "RF-", 4)


def next_order_id(session: Session) -> str:
    return _next(list(session.exec(select(Order.id)).all()), "OR-", 4, floor=2000)


def next_challenge_id(session: Session) -> str:
    """Counts real challenges and ids reserved by Route C drafts that are still waiting."""
    taken = list(session.exec(select(Challenge.id)).all())
    drafts = session.exec(select(DropOff.challenge_draft).where(col(DropOff.challenge_draft).is_not(None))).all()
    taken += [dr.get("challenge_id", "") for dr in drafts if dr]
    return _next(taken, "CH-", 3)


def new_drop_off_code(session: Session) -> str:
    for _ in range(20):
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(4))
        if session.get(DropOff, code) is None:
            return code
    raise RuntimeError("could not find a free drop-off code")


def with_retry(session: Session, attempt: Callable[[], T], tries: int = 3) -> T:
    """Run `attempt` (which adds rows and commits); on a unique-id clash roll back and try again."""
    for i in range(tries):
        try:
            return attempt()
        except IntegrityError:
            session.rollback()
            if i == tries - 1:
                raise
    raise AssertionError("unreachable")
