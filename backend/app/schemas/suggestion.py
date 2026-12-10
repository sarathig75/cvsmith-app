import uuid
from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_serializer

from app.schemas.common import as_utc

SuggestionField = Literal["summary", "experience", "projects", "headline"]


class SuggestionContext(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field("", max_length=200)
    company: str = Field("", max_length=200)


class SuggestionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    field: SuggestionField
    entry_id: Optional[str] = Field(None, max_length=64)
    # Length is checked in the service (after trimming) so the message can be friendly.
    text: str = Field(..., max_length=20000)
    context: SuggestionContext = SuggestionContext()
    # For a single bullet listed by GET /api/suggestions/weak-bullets: why it was listed (its `kinds`). The writer is
    # told to fix exactly that, and a rewrite that does not fix it is not offered (it comes back unchanged).
    fix: List[Literal["short", "long", "filler", "verb", "repeat"]] = Field(default_factory=list, max_length=5)


class AnswersIn(BaseModel):
    """Answers about one job or project that has no description yet; the AI writes the description from them."""
    model_config = ConfigDict(extra="forbid")

    field: Literal["experience", "projects"]
    entry_id: Optional[str] = Field(None, max_length=64)
    did: str = Field("", max_length=2000)
    tools: str = Field("", max_length=1000)
    numbers: str = Field("", max_length=1000)
    context: SuggestionContext = SuggestionContext()


class FactIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    bullet: int = Field(..., ge=1, le=50)  # the bullet of the description, counted from 1
    text: str = Field("", max_length=200)  # what the user typed for it (a number is required)


class FactsIn(BaseModel):
    """Numbers the user adds to named bullets of a job or project description; the AI adds nothing else."""
    model_config = ConfigDict(extra="forbid")

    field: Literal["experience", "projects"]
    entry_id: Optional[str] = Field(None, max_length=64)
    text: str = Field(..., max_length=20000)  # the description as it is now
    facts: List[FactIn] = Field(..., max_length=20)
    context: SuggestionContext = SuggestionContext()


class SuggestionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    field: SuggestionField
    entry_id: Optional[str] = None
    original: str = Field(validation_alias="original_text")
    suggested: str = Field(validation_alias="suggested_text")
    changed: bool
    status: Literal["pending", "accepted", "declined", "unchanged"]
    created_at: datetime
    # Names in the suggestion that the CV does not contain: the user is asked to add them first. Only on
    # the create response; not stored.
    missing_details: List[str] = []

    @field_serializer("created_at")
    def _ser_created(self, v: datetime) -> str:
        return as_utc(v).isoformat()


class DecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["accepted", "declined"]


class WeakBulletOut(BaseModel):
    """A bullet that holds back a wording check, with why, in plain words."""
    field: Literal["experience", "projects"]
    entry_id: Optional[str] = None
    text: str
    kinds: List[str]
    reasons: List[str]
