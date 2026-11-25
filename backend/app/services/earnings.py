from dataclasses import dataclass

from sqlalchemy import func
from sqlmodel import Session, select

from app.enums import LedgerStatus, PayoutStatus
from app.models import LedgerEntry, Payout


@dataclass(frozen=True)
class Balance:
    earned_cents: int  # all shares from sold pieces
    paid_out_cents: int  # payouts already paid
    requested_cents: int  # payouts requested, not yet paid
    ready_cents: int  # what the member can still request


def member_balance(session: Session, user_id: int) -> Balance:
    earned = session.exec(
        select(func.coalesce(func.sum(LedgerEntry.amount_cents), 0)).where(
            LedgerEntry.user_id == user_id,
            LedgerEntry.status.in_([LedgerStatus.ready, LedgerStatus.paid]),  # type: ignore[attr-defined]
        )
    ).one()

    def payouts(status: PayoutStatus) -> int:
        return session.exec(
            select(func.coalesce(func.sum(Payout.amount_cents), 0)).where(
                Payout.user_id == user_id, Payout.status == status
            )
        ).one()

    paid, requested = payouts(PayoutStatus.paid), payouts(PayoutStatus.requested)
    return Balance(int(earned), int(paid), int(requested), int(earned) - int(paid) - int(requested))
