from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.routes.deps import get_current_user
from app.schemas.billing import BalanceOut
from app.services import credits_service

router = APIRouter(prefix="/api/billing", tags=["billing"])


@router.get("/balance", response_model=BalanceOut)
def get_balance(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return credits_service.balance(db, user)
