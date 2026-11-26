"""SQLModel tables from design/tech-design.md (Data model), except the rulebook tables (M2).

Human-facing ids (RF-0157, CH-031, 4K7Q, OR-2041) are string primary keys; the rest are integers.
Enums are stored as their string values (VARCHAR, no native Postgres enum types).
"""

from datetime import UTC, datetime
from enum import Enum
from typing import Any

from sqlalchemy import JSON, Column, DateTime
from sqlalchemy import Enum as SAEnum
from sqlmodel import Field, SQLModel

from app.enums import (
    ChallengeStatus,
    Delivery,
    DropOffRoute,
    DropOffStatus,
    GuideLabel,
    ItemRoute,
    ItemStatus,
    LedgerShare,
    LedgerStatus,
    ListingStatus,
    PayoutStatus,
    QCDecision,
    Role,
)


def utcnow() -> datetime:
    return datetime.now(UTC)


def as_utc(dt: datetime) -> datetime:
    """SQLite hands back naive datetimes; everything we store is UTC."""
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def enum_type(enum: type[Enum]) -> SAEnum:
    return SAEnum(
        enum,
        native_enum=False,
        create_constraint=False,
        length=20,
        values_callable=lambda e: [m.value for m in e],
    )


def ts(nullable: bool = False, default: bool = True) -> Any:
    kwargs: dict[str, Any] = {"sa_type": DateTime(timezone=True), "nullable": nullable}
    if default:
        kwargs["default_factory"] = utcnow
    else:
        kwargs["default"] = None
    return Field(**kwargs)


def json_col(default_factory: Any = dict) -> Any:
    return Field(default_factory=default_factory, sa_column=Column(JSON, nullable=False))


class User(SQLModel, table=True):
    __tablename__ = "users"
    id: int | None = Field(default=None, primary_key=True)
    name: str = Field(max_length=80)
    email: str = Field(max_length=254, unique=True, index=True)
    password_hash: str
    role: Role = Field(default=Role.member, sa_type=enum_type(Role))
    created_at: datetime = ts()


class Garment(SQLModel, table=True):
    __tablename__ = "garments"
    id: str = Field(primary_key=True, max_length=12)  # RF-0157
    owner_id: int = Field(foreign_key="users.id", index=True)
    type: str = Field(max_length=40)
    fabric: str | None = Field(default=None, max_length=40)
    size: str | None = Field(default=None, max_length=20)
    issues: list[str] = json_col(list)
    description: str = Field(default="", max_length=400)
    photo_path: str | None = None
    profile: dict[str, Any] = json_col(dict)
    created_at: datetime = ts()


class Scan(SQLModel, table=True):
    """Route A guide-request log; also the cache (same input_hash + rulebook version = no model call)."""

    __tablename__ = "scans"
    id: int | None = Field(default=None, primary_key=True)
    garment_id: str = Field(foreign_key="garments.id", index=True)
    source: str = Field(max_length=20)  # model / cache / rulebook / none
    model: str | None = Field(default=None, max_length=80)
    image_hash: str | None = Field(default=None, max_length=64)  # unused since the text-only design
    inputs: dict[str, Any] | None = Field(default=None, sa_column=Column(JSON, nullable=True))
    input_hash: str | None = Field(default=None, max_length=64, index=True)
    result: dict[str, Any] = json_col(dict)
    latency_ms: int = 0
    created_at: datetime = ts()


class Item(SQLModel, table=True):
    __tablename__ = "items"
    id: int | None = Field(default=None, primary_key=True)
    garment_id: str = Field(foreign_key="garments.id", index=True)
    project_id: str | None = Field(default=None, max_length=60)  # rulebook project key (M2)
    title: str = Field(max_length=120)
    route: ItemRoute = Field(sa_type=enum_type(ItemRoute))
    maker_id: int | None = Field(default=None, foreign_key="users.id", index=True)  # None = the Lab
    donor_id: int | None = Field(default=None, foreign_key="users.id", index=True)
    status: ItemStatus = Field(default=ItemStatus.making, sa_type=enum_type(ItemStatus))
    created_at: datetime = ts()
    updated_at: datetime = ts()


class Guide(SQLModel, table=True):
    __tablename__ = "guides"
    id: int | None = Field(default=None, primary_key=True)
    item_id: int = Field(foreign_key="items.id", unique=True)
    title: str = Field(max_length=120)
    steps: list[dict[str, Any]] = json_col(list)  # frozen once saved
    label: GuideLabel = Field(default=GuideLabel.lab_verified, sa_type=enum_type(GuideLabel))
    rulebook_version: str = Field(default="v1", max_length=20)
    created_at: datetime = ts()


class StepProgress(SQLModel, table=True):
    __tablename__ = "step_progress"
    id: int | None = Field(default=None, primary_key=True)
    item_id: int = Field(foreign_key="items.id", index=True)
    step_no: int
    done_at: datetime = ts()


class DropOff(SQLModel, table=True):
    __tablename__ = "drop_offs"
    code: str = Field(primary_key=True, max_length=8)  # 4K7Q
    garment_id: str = Field(foreign_key="garments.id", index=True)
    route: DropOffRoute = Field(sa_type=enum_type(DropOffRoute))
    status: DropOffStatus = Field(default=DropOffStatus.waiting, sa_type=enum_type(DropOffStatus))
    # Route C: what the member posted; the challenge row is created when the Lab receives it.
    challenge_draft: dict[str, Any] | None = Field(default=None, sa_column=Column(JSON, nullable=True))
    received_by: int | None = Field(default=None, foreign_key="users.id")
    received_at: datetime | None = ts(nullable=True, default=False)
    expires_at: datetime | None = ts(nullable=True, default=False)
    created_at: datetime = ts()


class Challenge(SQLModel, table=True):
    __tablename__ = "challenges"
    id: str = Field(primary_key=True, max_length=12)  # CH-031
    item_id: int = Field(foreign_key="items.id", index=True)
    title: str = Field(max_length=120)
    material: str = Field(default="", max_length=300)
    level: str = Field(max_length=20)  # Easy / Medium / Advanced
    tools: list[str] = json_col(list)
    est_earning_cents: int = 0
    status: ChallengeStatus = Field(default=ChallengeStatus.open, sa_type=enum_type(ChallengeStatus))
    claimed_by: int | None = Field(default=None, foreign_key="users.id", index=True)
    claimed_at: datetime | None = ts(nullable=True, default=False)
    expires_at: datetime | None = ts(nullable=True, default=False)
    created_at: datetime = ts()


class QCReview(SQLModel, table=True):
    __tablename__ = "qc_reviews"
    id: int | None = Field(default=None, primary_key=True)
    item_id: int = Field(foreign_key="items.id", index=True)
    reviewer_id: int = Field(foreign_key="users.id")
    checklist: dict[str, bool] = json_col(dict)
    decision: QCDecision = Field(sa_type=enum_type(QCDecision))
    feedback: str = Field(default="", max_length=600)
    created_at: datetime = ts()


class Listing(SQLModel, table=True):
    __tablename__ = "listings"
    id: int | None = Field(default=None, primary_key=True)
    item_id: int = Field(foreign_key="items.id", index=True)
    title: str = Field(max_length=120)
    category: str = Field(max_length=30)  # Bags / Home / Accessories
    price_cents: int
    made_by_label: str = Field(max_length=60)  # "Made by Noora P." / "Made by the Lab"
    source_text: str = Field(default="", max_length=80)  # "a pair of jeans"
    status: ListingStatus = Field(default=ListingStatus.live, sa_type=enum_type(ListingStatus))
    listed_at: datetime = ts()


class Order(SQLModel, table=True):
    __tablename__ = "orders"
    id: str = Field(primary_key=True, max_length=12)  # OR-2041
    buyer_id: int = Field(foreign_key="users.id", index=True)
    delivery: Delivery = Field(sa_type=enum_type(Delivery))
    delivery_cents: int = 0
    total_cents: int
    paid_at: datetime | None = ts(nullable=True, default=False)
    created_at: datetime = ts()


class OrderLine(SQLModel, table=True):
    __tablename__ = "order_lines"
    id: int | None = Field(default=None, primary_key=True)
    order_id: str = Field(foreign_key="orders.id", index=True)
    listing_id: int = Field(foreign_key="listings.id", index=True)
    price_cents: int


class LedgerEntry(SQLModel, table=True):
    __tablename__ = "ledger_entries"
    id: int | None = Field(default=None, primary_key=True)
    order_line_id: int = Field(foreign_key="order_lines.id", index=True)
    user_id: int | None = Field(default=None, foreign_key="users.id", index=True)  # None for fee / lab
    share: LedgerShare = Field(sa_type=enum_type(LedgerShare))
    amount_cents: int
    status: LedgerStatus = Field(default=LedgerStatus.ready, sa_type=enum_type(LedgerStatus))
    created_at: datetime = ts()


class Payout(SQLModel, table=True):
    __tablename__ = "payouts"
    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    amount_cents: int
    status: PayoutStatus = Field(default=PayoutStatus.requested, sa_type=enum_type(PayoutStatus))
    created_at: datetime = ts()


# Children first: the order rows are deleted in on reset.
TABLES_DELETE_ORDER: list[type[SQLModel]] = [
    LedgerEntry,
    Payout,
    OrderLine,
    Order,
    QCReview,
    Challenge,
    Listing,
    StepProgress,
    Guide,
    Scan,
    DropOff,
    Item,
    Garment,
    User,
]
