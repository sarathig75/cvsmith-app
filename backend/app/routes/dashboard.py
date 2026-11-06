from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.routes.deps import get_current_user
from app.schemas.dashboard import AtsOut, DashboardOut, PreviewIn, PreviewOut
from app.services import cv_service, event_service
from app.services.ats import lock as ats_lock
from app.services.ats import service as ats_service
from app.services.ats.facts import content_from_resume
from app.services.dashboard_service import cv_strength, state_of
from app.services.pdf_service import PdfRenderer, get_pdf_renderer
from app.utils import errors

router = APIRouter(prefix="/api", tags=["dashboard"])


@router.get("/dashboard", response_model=DashboardOut)
def dashboard(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    renderer: PdfRenderer = Depends(get_pdf_renderer),
):
    """Home for logged-in users. Scores are computed on each read from the saved CV."""
    cv = cv_service.get_cv(db, user)
    state = state_of(cv)
    if state in ("no_cv", "parsing", "needs_details"):
        return {"state": state, "cv_strength": None, "ats": None, "plan": user.plan}
    content = cv.content or content_from_resume(cv.json_resume)
    unlocked = user.suggestion_credits > 0
    return {"state": state, "cv_strength": cv_strength(content, user.email),
            "ats": ats_lock.apply(ats_service.current_score(db, cv, renderer), unlocked), "plan": user.plan}


@router.get("/ats", response_model=AtsOut)
def ats(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    renderer: PdfRenderer = Depends(get_pdf_renderer),
):
    """The ATS format score before (uploaded file) and after (saved CV as PDF) for the Canvas."""
    cv = cv_service.get_cv(db, user)
    if cv is None:
        return {"before": None, "after": None}
    unlocked = user.suggestion_credits > 0
    return {"before": ats_lock.apply(ats_service.before_score(cv), unlocked),
            "after": ats_lock.apply(ats_service.current_score(db, cv, renderer), unlocked)}


@router.post("/ats/preview", response_model=PreviewOut)
def ats_preview(
    body: PreviewIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    renderer: PdfRenderer = Depends(get_pdf_renderer),
):
    """The score of the saved CV with these texts in place of the saved ones: what accepting suggestions would do. Needs
    credits, like the details of the score. Nothing is saved and nothing is charged."""
    if user.suggestion_credits <= 0:
        raise errors.payment_required("suggestion")
    cv = cv_service.get_cv(db, user)
    content = (cv.content or content_from_resume(cv.json_resume)) if cv and (cv.content or cv.json_resume) else None
    if not content:
        raise errors.not_found("You have no CV yet.")
    # The layout of the CV as it is now, found the same way the score shown on screen finds it (a stored one is only
    # used when it belongs to the current content), so "now" here is that score and not a nearby number.
    layout = ats_service.after_layout(db, cv, renderer)
    return ats_service.preview(content, [c.model_dump() for c in body.changes], layout)


@router.post("/next/viewed", status_code=204)
def next_viewed(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Funnel step: the user reached the "what next" page after a download (step only, no content)."""
    event_service.record(db, user.id, "next_viewed")
