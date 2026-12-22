from typing import Literal, Optional

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.event import CLIENT_EVENT_TYPES
from app.models.user import User
from app.routes.deps import get_current_user
from app.services import event_service

router = APIRouter(prefix="/api/events", tags=["events"])

WORD = r"^[a-z_]{1,30}$"  # a short lowercase word: nothing a user typed can fit the pattern by accident


class ClientEventIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    event: Literal[CLIENT_EVENT_TYPES]  # type: ignore[valid-type]
    option: Optional[str] = Field(None, pattern=WORD)  # which guide option or kind of detail
    source: Optional[Literal["ai", "answers", "facts", "free"]] = None


@router.post("", status_code=status.HTTP_204_NO_CONTENT)
def record_client_event(body: ClientEventIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Guided Canvas steps. Never CV content: the metadata is an option name and a source."""
    meta = {k: v for k, v in (("option", body.option), ("source", body.source)) if v}
    event_service.record(db, user.id, body.event, meta)
