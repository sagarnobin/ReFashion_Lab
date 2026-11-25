from fastapi import APIRouter, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlmodel import select

from app.config import get_settings
from app.deps import CurrentUser, SessionDep
from app.enums import Role
from app.models import User
from app.schemas import LoginIn, RegisterIn, TokenOut, UserOut
from app.security import create_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

EMAIL_TAKEN = "An account with this email already exists"
BAD_LOGIN = "Email or password is wrong"
NOT_STAFF = "This account isn't a Lab staff account"


def _token_out(user: User) -> TokenOut:
    assert user.id is not None
    return TokenOut(
        access_token=create_token(user.id, user.role),
        expires_in=get_settings().jwt_ttl_hours * 3600,
        user=UserOut.model_validate(user),
    )


@router.post("/register", response_model=TokenOut, status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, session: SessionDep) -> TokenOut:
    """Creates a member account. There is no way to create a Lab account through the API."""
    if session.exec(select(User).where(User.email == body.email)).first():
        raise HTTPException(status.HTTP_409_CONFLICT, EMAIL_TAKEN)
    user = User(name=body.name, email=body.email, password_hash=hash_password(body.password), role=Role.member)
    session.add(user)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, EMAIL_TAKEN) from None
    session.refresh(user)
    return _token_out(user)


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, session: SessionDep) -> TokenOut:
    user = session.exec(select(User).where(User.email == body.email)).first()
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, BAD_LOGIN)
    if body.as_role == Role.lab and user.role != Role.lab:
        raise HTTPException(status.HTTP_403_FORBIDDEN, NOT_STAFF)
    return _token_out(user)


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> User:
    return user
