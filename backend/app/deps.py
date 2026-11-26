from collections.abc import Callable
from datetime import UTC
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlmodel import Session

from app.db import get_session
from app.enums import Role
from app.models import User
from app.security import decode_token

bearer = HTTPBearer(auto_error=False)

SessionDep = Annotated[Session, Depends(get_session)]


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def current_user(
    session: SessionDep,
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> User:
    if creds is None or creds.scheme.lower() != "bearer":
        raise _unauthorized("Sign in to continue")
    try:
        payload = decode_token(creds.credentials)
        user_id = int(payload["sub"])
    except jwt.ExpiredSignatureError:
        raise _unauthorized("Your session has expired. Sign in again") from None
    except (jwt.PyJWTError, ValueError, KeyError):
        raise _unauthorized("Sign in to continue") from None
    user = session.get(User, user_id)
    # Role comes from the database, not the token, so a stale token can't keep an old role.
    if user is None or user.role != payload.get("role"):
        raise _unauthorized("Sign in to continue")
    # A reset re-creates every user row, so tokens issued before it stop working (and a token
    # can never carry over to a new account that reuses the same id).
    created = user.created_at if user.created_at.tzinfo else user.created_at.replace(tzinfo=UTC)
    if int(payload["iat"]) < int(created.timestamp()):
        raise _unauthorized("Your session has ended. Sign in again")
    return user


CurrentUser = Annotated[User, Depends(current_user)]


def _member_only(user: CurrentUser) -> User:
    if user.role != Role.member:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This is for member accounts")
    return user


# Member screens: the Lab console never uses them, so staff tokens get 403 here.
MemberUser = Annotated[User, Depends(_member_only)]


async def reject_price_fields(request: Request) -> None:
    """Only the Lab sets prices. Any member mutation carrying a price-like field (query, JSON or form)
    gets 422 instead of being silently ignored."""

    def bad(keys: object) -> bool:
        return isinstance(keys, dict) and any("price" in str(k).lower() for k in keys)

    found = any("price" in k.lower() for k in request.query_params)
    ctype = request.headers.get("content-type", "")
    if not found and "application/json" in ctype:
        try:
            found = bad(await request.json())
        except ValueError:
            found = False  # malformed JSON: let normal validation answer
    elif not found and ("multipart/form-data" in ctype or "application/x-www-form-urlencoded" in ctype):
        found = any("price" in k.lower() for k in (await request.form()).keys())
    if found:
        raise HTTPException(status_code=422, detail="Only the Lab sets prices")


NoPrice = Depends(reject_price_fields)


def require_role(role: Role | str) -> Callable[[User], User]:
    def checker(user: CurrentUser) -> User:
        if user.role != role:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You don't have access to this")
        return user

    return checker
