from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.enums import (
    ChallengeStatus,
    Delivery,
    DropOffRoute,
    DropOffStatus,
    ItemRoute,
    ItemStatus,
    ListingStatus,
    PayoutStatus,
    QCDecision,
    Role,
)

Email = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"),
]
# bcrypt only uses the first 72 bytes, so longer passwords are refused rather than silently cut.
Password = Annotated[str, StringConstraints(min_length=8, max_length=72)]


class RegisterIn(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    email: Email
    password: Password


class LoginIn(BaseModel):
    email: Email
    password: Annotated[str, StringConstraints(min_length=1, max_length=72)]
    as_role: Role = Role.member


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    role: Role


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int = Field(description="Seconds until the token expires")
    user: UserOut


class TrailStep(BaseModel):
    key: Literal["started", "made", "check", "listed", "sold"]
    label: str
    at: datetime | None


class ProfileEntry(BaseModel):
    """One row of My profile: an item, or a garment still waiting at drop-off."""

    kind: Literal["item", "drop_off"]
    id: int | None  # item id; None for a drop-off without an item yet
    garment_id: str
    code: str | None = None  # drop-off code
    title: str
    role: Literal["maker", "donor"]
    route: ItemRoute
    route_text: str
    status: str  # an ItemStatus value, or "drop_off"
    maker_id: int | None
    donor_id: int | None
    trail: list[TrailStep]
    feedback: str | None = None
    guide_step: int | None = None
    guide_steps: int | None = None
    kept: bool = False  # Route A: the member finished and kept the piece
    listing_id: int | None = None
    price_cents: int | None = None
    photo_url: str | None = None
    swatch: Literal["denim", "plaid", "knit", "stripe", "cord", "linen", "patch"] = "patch"
    updated_at: datetime


class GarmentOut(BaseModel):
    id: str
    owner_id: int
    type: str
    fabric: str | None
    size: str | None
    issues: list[str]
    where: list[str]
    condition: str | None = None
    damage_size: str | None = None
    description: str
    photo_url: str | None
    closeup_url: str | None
    created_at: datetime


class DropOffOut(BaseModel):
    code: str
    garment_id: str
    garment_type: str
    route: DropOffRoute
    status: DropOffStatus
    challenge_id: str | None
    challenge_draft: dict[str, Any] | None
    donor_name: str
    expires_at: datetime | None
    received_at: datetime | None
    created_at: datetime
    swatch: Literal["denim", "plaid", "knit", "stripe", "cord", "linen", "patch"] = "patch"


class ChallengeOut(BaseModel):
    id: str
    item_id: int
    garment_id: str
    title: str
    material: str
    level: str
    tools: list[str]
    needs_machine: bool
    est_earning_cents: int
    status: ChallengeStatus
    days_left: int | None
    claimed_by: int | None
    claimed_by_name: str | None
    claimed_by_me: bool = False
    donor_name: str | None
    item_status: ItemStatus
    photo_url: str | None
    swatch: Literal["denim", "plaid", "knit", "stripe", "cord", "linen", "patch"] = "patch"
    created_at: datetime


class ListingOut(BaseModel):
    id: int
    item_id: int
    garment_id: str
    title: str
    category: str
    price_cents: int
    made_by: Literal["lab", "maker"]
    made_by_label: str
    source_text: str
    status: ListingStatus
    just_listed: bool
    photo_url: str | None
    swatch: Literal["denim", "plaid", "knit", "stripe", "cord", "linen", "patch"] = "patch"
    listed_at: datetime


class OrderLineOut(BaseModel):
    listing_id: int
    title: str
    price_cents: int


class OrderOut(BaseModel):
    id: str
    delivery: Delivery
    delivery_cents: int
    total_cents: int
    paid_at: datetime | None
    lines: list[OrderLineOut]
    simulated: bool = Field(True, description="No payment gateway is connected")


class SaleRow(BaseModel):
    listing_id: int
    piece: str
    role: Literal["maker", "donor"]
    route: ItemRoute
    sold_for_cents: int
    fee_cents: int
    you_cents: int
    lab_cents: int
    other_cents: int
    sold_at: datetime | None


class EarningsOut(BaseModel):
    ready_cents: int
    paid_out_cents: int
    requested_cents: int
    earned_cents: int
    waiting_items: int
    donor_garments: int
    sales: list[SaleRow]


class PayoutOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: int
    amount_cents: int
    status: PayoutStatus
    created_at: datetime


class LabPayoutOut(PayoutOut):
    user_name: str


class QCItemOut(BaseModel):
    item_id: int
    garment_id: str
    title: str
    maker_name: str
    route: ItemRoute
    route_text: str
    status: ItemStatus
    project_id: str | None
    suggested_price_cents: int
    suggested_category: str
    challenge_id: str | None
    photo_url: str | None
    swatch: Literal["denim", "plaid", "knit", "stripe", "cord", "linen", "patch"] = "patch"
    last_feedback: str | None
    submitted_at: datetime


class LabListingOut(ListingOut):
    maker_name: str | None
    donor_name: str | None


# ---- request bodies


class ItemCreateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")  # members can't slip in a price or anything else
    garment_id: str
    route: ItemRoute
    # Route C
    title: Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)] | None = None
    project: str | None = None  # "Envelope cushion cover" / "Patchwork tote" / "Maker decides"
    level: Literal["Easy", "Medium", "Advanced"] | None = None
    tools: list[str] = Field(default_factory=list, max_length=6)
    notes: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""
    # Route A: which option of which guide request (the server takes the option from its own log)
    scan_id: int | None = None
    option_index: int | None = Field(None, ge=0, le=2)


class ItemCreateOut(BaseModel):
    drop_off: DropOffOut | None = None  # Routes B and C
    item_id: int | None = None  # Route A: the new item with its frozen guide


class OrderIn(BaseModel):
    model_config = ConfigDict(extra="forbid")  # the price comes from the listing, never the buyer
    listing_ids: list[int] = Field(min_length=1, max_length=10)
    delivery: Delivery = Delivery.pickup


class QCIn(BaseModel):
    checklist: dict[str, bool]
    decision: QCDecision
    feedback: Annotated[str, StringConstraints(max_length=600)] = ""
    # Only the Lab sets prices: required to approve (the QC screen pre-fills the project's suggestion).
    price_cents: int | None = Field(None, ge=100, le=100_000)
    category: Literal["Bags", "Home", "Accessories", "Clothing"] | None = None

    @model_validator(mode="after")
    def price_needed_to_approve(self) -> "QCIn":
        if self.decision == QCDecision.approve and self.price_cents is None:
            raise ValueError("Set a price before approving")
        return self


class QCOut(BaseModel):
    item_id: int
    status: ItemStatus
    listing: ListingOut | None


class ReceiveIn(BaseModel):
    decision: Literal["make", "challenge"]
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)] | None = None
    level: Literal["Easy", "Medium", "Advanced"] | None = None
    tools: list[str] = Field(default_factory=list, max_length=6)
    project_id: str | None = None


class ReceiveOut(BaseModel):
    drop_off: DropOffOut
    item_id: int
    challenge: ChallengeOut | None


class LabChallengeIn(BaseModel):
    garment_id: str
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    level: Literal["Easy", "Medium", "Advanced"] = "Medium"
    tools: list[str] = Field(default_factory=list, max_length=6)
    project_id: str | None = None
    material: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""


class ListingPatchIn(BaseModel):
    """Lab only: hide/show a listing and/or change its price."""

    model_config = ConfigDict(extra="forbid")
    status: Literal["live", "hidden"] | None = None
    price_cents: int | None = Field(None, ge=100, le=100_000)

    @model_validator(mode="after")
    def something_to_change(self) -> "ListingPatchIn":
        if self.status is None and self.price_cents is None:
            raise ValueError("Send a status, a price, or both")
        return self


class LabListingIn(BaseModel):
    garment_id: str
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    category: Literal["Bags", "Home", "Accessories", "Clothing"]
    price_cents: int = Field(ge=100, le=100_000)
    project_id: str | None = None


class ProductRow(BaseModel):
    title: str
    made_by: str
    sold: int
    revenue_cents: int
    lab_cents: int


class OverviewOut(BaseModel):
    period: Literal["today", "week", "all"]
    sales_cents: int
    orders: int
    lab_share_cents: int
    fee_cents: int
    owed_to_members_cents: int
    payout_requests: int
    garments_received: int
    pipeline: dict[str, int]
    products: list[ProductRow]


# ---- Route A guide


class GuideStepOut(BaseModel):
    no: int
    tag: str
    variant: str | None
    picture: str  # "tag" or "tag-variant"; the frontend draws the matching illustration
    picture_alt: str = ""  # the picture's description from tags.json
    title: str
    text: str
    done_when: str
    safety: str  # from the rulebook, never written by the model
    tools: list[str] = []  # the tag's tools from the rulebook
    note: str | None = None  # rulebook note for this garment ("For your jeans: …")


class GuideOptionOut(BaseModel):
    project_id: str
    title: str
    why: str
    level: Literal["beginner", "intermediate", "confident"]
    minutes: int
    tools: list[str]
    label: Literal["lab_verified", "lab_tailored", "ai_suggestion"]
    label_text: str
    category: str | None
    steps: list[GuideStepOut]


class NoMatchOut(BaseModel):
    message: str
    offer_routes: list[str]


class GuideOptionsOut(BaseModel):
    scan_id: int
    source: Literal["model", "cache", "rulebook", "none"]
    model: str | None
    latency_ms: int
    approach: str
    approach_label: str
    reason: str
    summary: str
    fabric_notes: str
    profile: dict[str, Any]
    rulebook_version: str
    options: list[GuideOptionOut]
    no_match: NoMatchOut | None = None


class RouteAAnswersOut(BaseModel):
    goal: Literal["home", "bag_accessory", "wear_again", "surprise"]
    tools: list[str]
    skill: Literal["first_time", "some", "confident"]
    time: Literal["under_1h", "afternoon", "weekend"]


class GuideStateOut(BaseModel):
    item_id: int
    garment_id: str
    title: str
    label: Literal["lab_verified", "lab_tailored", "ai_suggestion"]
    label_text: str
    rulebook_version: str
    status: ItemStatus
    steps: list[GuideStepOut]
    done: list[int]
    current: int  # first step not done (1-based), or len(steps) + 1 when all are done
    finished: bool
    kept: bool
    result_photo_url: str | None


class FinishIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    choice: Literal["sell", "keep"]


class QCStatsOut(BaseModel):
    pending: int
    approved_today: int
    returned_today: int


class AvailableGarmentOut(BaseModel):
    garment_id: str
    code: str  # drop-off code, challenge id, or garment id: what the desk calls it
    garment_type: str
    donor_name: str
    kind: Literal["received", "lab_bench"]
    item_title: str | None
    label: str  # "9PX1 · Two pairs of jeans (Ville H.)"


class ResetOut(BaseModel):
    counts: dict[str, int]
    session_cleared: bool = Field(
        True, description="All sessions are invalid after a reset; the frontend signs the user out."
    )
