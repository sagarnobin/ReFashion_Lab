from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.enums import ItemRoute, ItemStatus, Role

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


class ItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    garment_id: str
    title: str
    route: ItemRoute
    status: ItemStatus
    maker_id: int | None
    donor_id: int | None
    updated_at: datetime


class ResetOut(BaseModel):
    counts: dict[str, int]
    session_cleared: bool = Field(
        True, description="All sessions are invalid after a reset; the frontend signs the user out."
    )
