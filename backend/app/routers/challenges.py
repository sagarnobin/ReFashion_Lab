from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query, status
from sqlmodel import col, select

from app.deps import NoPrice, MemberUser, SessionDep
from app.enums import ChallengeStatus
from app.models import Challenge, Item
from app.schemas import ChallengeOut, ProfileEntry
from app.services.lifecycle import claim, release_expired, submit_item
from app.views import challenge_out, profile_entry

router = APIRouter(prefix="/api/challenges", tags=["challenges"])


@router.get("", response_model=list[ChallengeOut])
def board(
    user: MemberUser,
    session: SessionDep,
    level: Annotated[Literal["Easy", "Medium", "Advanced"] | None, Query()] = None,
    no_machine: bool = False,
) -> list[ChallengeOut]:
    """The public board: open and claimed challenges only."""
    release_expired(session)
    q = select(Challenge).where(col(Challenge.status).in_([ChallengeStatus.open, ChallengeStatus.claimed]))
    if level:
        q = q.where(Challenge.level == level)
    rows = [challenge_out(session, ch, user.id) for ch in session.exec(q.order_by(col(Challenge.id).desc())).all()]
    if no_machine:
        rows = [r for r in rows if not r.needs_machine]
    return rows


def _get(session: SessionDep, challenge_id: str) -> Challenge:
    ch = session.get(Challenge, challenge_id.upper())
    if ch is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Challenge not found")
    return ch


@router.post("/{challenge_id}/claim", response_model=ChallengeOut, dependencies=[NoPrice])
def claim_challenge(challenge_id: str, user: MemberUser, session: SessionDep) -> ChallengeOut:
    """Claim it: collect the material within 3 days, make it within 14. You earn 70% when it sells."""
    release_expired(session)
    return challenge_out(session, claim(session, user, _get(session, challenge_id)), user.id)


@router.post("/{challenge_id}/submit", response_model=ProfileEntry, dependencies=[NoPrice])
def submit_challenge(challenge_id: str, user: MemberUser, session: SessionDep) -> ProfileEntry:
    release_expired(session)
    ch = _get(session, challenge_id)
    if ch.claimed_by != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Challenge not found")
    item = session.get(Item, ch.item_id)
    assert item is not None
    return profile_entry(session, user, submit_item(session, user, item))
