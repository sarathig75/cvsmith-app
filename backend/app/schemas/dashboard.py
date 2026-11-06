from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class AtsCheckOut(BaseModel):
    id: str
    label: str
    passed: bool
    points: float
    max: int
    fix: Optional[str] = None
    # Older stored scores lack these two.
    group: Optional[str] = None
    fix_kind: Optional[str] = None


class GroupOut(BaseModel):
    key: str
    label: str
    points: float
    max: int
    percent: int
    issues: int


class FirstFixOut(BaseModel):
    check_id: str
    text: str
    points: int


class TeaserItemOut(BaseModel):
    label: str                           # the name of a failing check, nothing about where or how to fix it
    group: Optional[str] = None


class TeaserOut(BaseModel):
    """What a user without credits sees instead of the details: the issues by name and the most they could add."""
    issues: int
    points: int                          # up to this many points can be gained
    items: List[TeaserItemOut] = []


class AtsScoreOut(BaseModel):
    score: int
    checks: List[AtsCheckOut]
    first_fix: Optional[FirstFixOut] = None
    framework: str
    groups: List[GroupOut] = []
    details_locked: bool = False
    teaser: Optional[TeaserOut] = None


class DashboardOut(BaseModel):
    state: Literal["no_cv", "parsing", "ready", "needs_details"]
    ats: Optional[AtsScoreOut] = None
    plan: Literal["free", "pro"]


class AtsOut(BaseModel):
    """before: the uploaded file (kept when it was parsed); after: the saved CV as the Classic PDF."""
    before: Optional[AtsScoreOut] = None
    after: Optional[AtsScoreOut] = None


class PreviewChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    field: Literal["experience", "projects", "summary", "headline", "skills", "education"]
    entry_id: Optional[str] = Field(None, max_length=64)
    text: str = Field(..., max_length=20000)


class PreviewIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    changes: List[PreviewChange] = Field(..., max_length=40)


class PreviewCheckOut(BaseModel):
    id: str
    passed: bool
    points: float


class PreviewOut(BaseModel):
    """The score of the saved CV now, and with the given texts in place of the saved ones (nothing is saved)."""
    score_now: int
    score_after: int
    checks_now: List[PreviewCheckOut]
    checks_after: List[PreviewCheckOut]
