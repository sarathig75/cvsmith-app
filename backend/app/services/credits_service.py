"""Credits and tokens (docs/API_CONTRACT.md, "Pricing and payments, India launch").

Suggestion credits are bought in packs of 20 and never expire; everyone also has one free suggestion per
calendar month (UTC). JSON exports and job alignments are bought one at a time (tokens). Every spend is one
atomic UPDATE ... WHERE balance > 0, so a balance can never go below 0, and every change is in `credit_ledger`.
"""
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.models.credit import LEDGER_KINDS, CreditLedger
from app.models.suggestion import Suggestion
from app.models.user import User, utcnow

COLUMN = {"suggestion": "suggestion_credits", "export": "export_tokens", "alignment": "alignment_tokens"}


def month_bounds(now: datetime):
    start = now.astimezone(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return start, (start + timedelta(days=32)).replace(day=1)


def free_suggestion_left(db: Session, user: User, now: Optional[datetime] = None) -> int:
    """1 until an accepted suggestion has used this month's free one, then 0."""
    start, end = month_bounds(now or utcnow())
    used = db.scalar(
        select(func.count()).select_from(Suggestion).where(
            Suggestion.user_id == user.id,
            Suggestion.charged == "free",
            Suggestion.decided_at >= start,
            Suggestion.decided_at < end,
        )
    ) or 0
    return 0 if used else 1


def balance(db: Session, user: User, now: Optional[datetime] = None) -> dict:
    db.refresh(user)
    _, resets_at = month_bounds(now or utcnow())
    return {
        "suggestion_credits": user.suggestion_credits,
        "free_suggestion_left": free_suggestion_left(db, user, now),
        "resets_at": resets_at,
        "export_tokens": user.export_tokens,
        "alignment_tokens": user.alignment_tokens,
        "details_unlocked": user.suggestion_credits > 0,
    }


def can_write_suggestion(db: Session, user: User) -> bool:
    db.refresh(user)
    return free_suggestion_left(db, user) > 0 or user.suggestion_credits > 0


def _ledger(db: Session, user_id: uuid.UUID, kind: str, delta: int, reason: str, ref_id=None) -> None:
    assert kind in LEDGER_KINDS
    db.add(CreditLedger(user_id=user_id, kind=kind, delta=delta, reason=reason, ref_id=ref_id))


def spend(db: Session, user: User, kind: str, reason: str, ref_id=None) -> bool:
    """Take one credit or token if there is one. Atomic; commits. False when the balance is 0."""
    column = getattr(User, COLUMN[kind])
    result = db.execute(update(User).where(User.id == user.id, column > 0).values({COLUMN[kind]: column - 1}))
    if result.rowcount != 1:
        db.rollback()
        return False
    _ledger(db, user.id, kind, -1, reason, ref_id)
    db.commit()
    db.refresh(user)
    return True


def give_back(db: Session, user: User, kind: str, reason: str = "given_back", ref_id=None) -> None:
    """Return one credit or token after a failed run. Commits."""
    column = getattr(User, COLUMN[kind])
    db.execute(update(User).where(User.id == user.id).values({COLUMN[kind]: column + 1}))
    _ledger(db, user.id, kind, 1, reason, ref_id)
    db.commit()
    db.refresh(user)


def grant(db: Session, user: User, kind: str, count: int, reason: str = "grant") -> None:
    """Add credits or tokens (a purchase, or the admin command). Commits."""
    if count <= 0:
        return
    column = getattr(User, COLUMN[kind])
    db.execute(update(User).where(User.id == user.id).values({COLUMN[kind]: column + count}))
    _ledger(db, user.id, kind, count, reason)
    db.commit()
    db.refresh(user)


def charge_accepted_suggestion(db: Session, user: User, suggestion: Suggestion) -> bool:
    """Pay for a suggestion the user accepts: the month's free one first, then one credit. Returns False when
    neither is left (the caller refuses the accept). A suggestion is paid for once."""
    if suggestion.charged:
        return True
    if free_suggestion_left(db, user) > 0:
        suggestion.charged = "free"
        return True
    if spend(db, user, "suggestion", "accepted", suggestion.id):
        suggestion.charged = "credit"
        return True
    return False
