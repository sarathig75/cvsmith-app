from typing import List

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.routes.deps import get_current_user
from app.services import event_service
from app.services.spelling_service import MAX_ITEM_CHARS, MAX_ITEMS, SpellChecker, get_spell_checker
from app.services.token_usage import metadata_of

router = APIRouter(prefix="/api/spelling", tags=["spelling"])


class ItemIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(..., min_length=1, max_length=120)
    text: str = Field(..., max_length=MAX_ITEM_CHARS)


class CheckIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: List[ItemIn] = Field(..., min_length=1, max_length=MAX_ITEMS)


class IssueOut(BaseModel):
    id: str
    wrong: str
    right: str


class CheckOut(BaseModel):
    issues: List[IssueOut]


@router.post("/check", response_model=CheckOut)
def check_spelling(
    body: CheckIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    checker: SpellChecker = Depends(get_spell_checker),
):
    """Likely typos in the given texts, each with the right spelling. Free; nothing is stored or changed."""
    items = [{"id": i.id, "text": i.text.strip()} for i in body.items if i.text.strip()]
    issues = checker.check(items) if items else []  # a sync route: the AI call runs in a worker thread
    event_service.record(db, user.id, "spelling_checked",
                         {"items": len(items), "found": len(issues), **metadata_of(checker)})
    return {"issues": issues}
