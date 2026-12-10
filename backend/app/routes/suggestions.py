import uuid
from typing import List

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.routes.deps import get_current_user
from app.schemas.suggestion import AnswersIn, DecisionIn, FactsIn, SuggestionIn, SuggestionOut, WeakBulletOut
from app.services import cv_service, event_service, learning_service, suggestion_service, weak_bullets
from app.services.suggestion_service import SuggestionWriter, get_writer
from app.services.token_usage import metadata_of
from app.utils import errors
from app.utils.errors import AppError

router = APIRouter(prefix="/api/suggestions", tags=["suggestions"])


@router.get("/weak-bullets", response_model=List[WeakBulletOut])
def list_weak_bullets(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The bullets of the saved CV that hold back the wording checks (free, no AI). Like the details of the score, for
    users with credits."""
    if user.suggestion_credits <= 0:
        raise errors.payment_required("suggestion")
    cv = cv_service.get_cv(db, user)
    return weak_bullets.weak_bullets(cv.content) if cv and cv.content else []


@router.post("", response_model=SuggestionOut, status_code=status.HTTP_201_CREATED)
def create_suggestion(
    body: SuggestionIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    writer: SuggestionWriter = Depends(get_writer),
):
    cv = cv_service.get_cv(db, user)
    try:
        # A sync route: FastAPI runs it in a worker thread, so the AI call never blocks the loop.
        row = suggestion_service.suggest(
            db, user, writer, body.field, body.entry_id, body.text,
            body.context.model_dump(), cv.id if cv else None, cv.content if cv else None, body.fix,
        )
    except AppError as exc:
        if exc.code == "PAYMENT_REQUIRED":
            event_service.record(db, user.id, "payment_prompt_shown", {"item": "suggestion", "field": body.field})
        raise
    event_service.record(db, user.id, "suggestion_requested",
                         {"field": body.field, "changed": row.changed,
                          "source": getattr(row, "source", "ai"), **metadata_of(writer)})
    return row


@router.post("/from-answers", response_model=SuggestionOut, status_code=status.HTTP_201_CREATED)
def create_from_answers(
    body: AnswersIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    writer: SuggestionWriter = Depends(get_writer),
):
    cv = cv_service.get_cv(db, user)
    try:
        row = suggestion_service.suggest_from_answers(
            db, user, writer, body.field, body.entry_id,
            {"did": body.did, "tools": body.tools, "numbers": body.numbers},
            body.context.model_dump(), cv.id if cv else None, cv.content if cv else None,
        )
    except AppError as exc:
        if exc.code == "PAYMENT_REQUIRED":
            event_service.record(db, user.id, "payment_prompt_shown", {"item": "suggestion", "field": body.field})
        raise
    event_service.record(db, user.id, "suggestion_requested",
                         {"field": body.field, "changed": True, "source": "answers", **metadata_of(writer)})
    return row


@router.post("/add-facts", response_model=SuggestionOut, status_code=status.HTTP_201_CREATED)
def create_with_facts(
    body: FactsIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    writer: SuggestionWriter = Depends(get_writer),
):
    cv = cv_service.get_cv(db, user)
    try:
        row = suggestion_service.suggest_with_facts(
            db, user, writer, body.field, body.entry_id, body.text, [(f.bullet, f.text) for f in body.facts],
            body.context.model_dump(), cv.id if cv else None, cv.content if cv else None,
        )
    except AppError as exc:
        if exc.code == "PAYMENT_REQUIRED":
            event_service.record(db, user.id, "payment_prompt_shown", {"item": "suggestion", "field": body.field})
        raise
    event_service.record(db, user.id, "suggestion_requested",
                         {"field": body.field, "changed": row.changed, "source": "facts", **metadata_of(writer)})
    return row


@router.patch("/{suggestion_id}", response_model=SuggestionOut)
def decide_suggestion(
    suggestion_id: uuid.UUID,
    body: DecisionIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return suggestion_service.decide(db, user, suggestion_id, body.status)


@router.post("/{suggestion_id}/edited", status_code=status.HTTP_204_NO_CONTENT)
def mark_suggestion_edited(
    suggestion_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    learning_service.mark_edited(db, user, suggestion_id)
