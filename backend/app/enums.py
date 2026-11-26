"""Status values exactly as in design/tech-design.md (Data model)."""

from enum import StrEnum


class Role(StrEnum):
    member = "member"
    lab = "lab"


class ItemRoute(StrEnum):
    diy = "diy"
    lab = "lab"
    challenge = "challenge"


class ItemStatus(StrEnum):
    making = "making"
    qc_waiting = "qc_waiting"
    returned = "returned"
    listed = "listed"
    sold = "sold"
    refine = "refine"


class DropOffRoute(StrEnum):
    lab = "lab"
    challenge = "challenge"


class DropOffStatus(StrEnum):
    waiting = "waiting"
    received = "received"


class ChallengeStatus(StrEnum):
    open = "open"
    claimed = "claimed"
    submitted = "submitted"
    lab = "lab"
    withdrawn = "withdrawn"
    expired = "expired"


class QCDecision(StrEnum):
    approve = "approve"
    return_ = "return"
    refine = "refine"


class ListingStatus(StrEnum):
    live = "live"
    hidden = "hidden"
    removed = "removed"
    sold = "sold"


class Delivery(StrEnum):
    pickup = "pickup"
    post = "post"


class LedgerShare(StrEnum):
    fee = "fee"
    maker = "maker"
    lab = "lab"
    donor = "donor"


class LedgerStatus(StrEnum):
    waiting = "waiting"
    ready = "ready"
    paid = "paid"


class PayoutStatus(StrEnum):
    requested = "requested"
    paid = "paid"


class GuideLabel(StrEnum):
    lab_verified = "lab_verified"  # rulebook template steps
    lab_tailored = "lab_tailored"  # a rulebook project, adapted by the model
    ai_suggestion = "ai_suggestion"  # a custom idea (project_id "custom")
