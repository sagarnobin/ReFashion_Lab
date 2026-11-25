from fastapi import APIRouter, Depends

from app.deps import SessionDep, require_role
from app.enums import Role
from app.schemas import ResetOut
from app.seed.run import reset_and_seed

# The Lab guard is applied once here, so no /api/lab route can forget it.
router = APIRouter(prefix="/api/lab", tags=["lab"], dependencies=[Depends(require_role(Role.lab))])


@router.post("/reset", response_model=ResetOut)
def reset_demo(session: SessionDep) -> ResetOut:
    """Restores the synthetic seed. Every session is invalid afterwards: the frontend signs out."""
    return ResetOut(counts=reset_and_seed(session))
