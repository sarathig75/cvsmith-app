from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class IssueOut(BaseModel):
    label: str
    points: int      # what fixing it adds
    advice: str
    target: str      # the Canvas section where it is fixed


class SectionOut(BaseModel):
    key: Literal["contact", "summary", "experience", "education", "skills", "projects", "others"]
    label: str
    points: int
    max: int
    complete: bool
    advice: Optional[str] = None  # what exactly is missing; null when the section is complete
    issues: List[IssueOut] = []   # one entry per thing that still costs points


class NextStepOut(BaseModel):
    section: str
    text: str
    points: int
    target: Optional[str] = None  # the Canvas section where it is fixed


class CvStrengthOut(BaseModel):
    percent: int
    sections: List[SectionOut]
    next_step: Optional[NextStepOut] = None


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


class TeaserOut(BaseModel):
    """What a user without credits sees instead of the details. The fix text beyond its first words is never sent."""
    issues: int
    points: int                          # up to this many points can be gained
    group: Optional[str] = None          # label of the biggest fix's group
    fix_points: int = 0
    fix_preview: Optional[str] = None    # first few words of the biggest fix
    free_fix: Optional[str] = None       # "dates_format" when the free sample fix applies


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
    cv_strength: Optional[CvStrengthOut] = None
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
