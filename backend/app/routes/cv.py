import json
import logging
from pathlib import PurePosixPath

from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models.cv import PARSING_PARTS
from app.routes.deps import get_current_user
from app.schemas.cv import CVOut, CVSave, PrivacyIn
from app.models.user import User, utcnow
from app.schemas.common import as_utc
from app.services import account_service, credits_service, cv_service, event_service, export_service
from app.services import resume as resume_service
from app.services.parse_queue import ParseQueue, get_parse_queue
from app.services.pdf_service import PdfError, PdfRenderer, get_pdf_renderer
from app.services.storage_service import StorageService, get_storage
from app.utils import errors

logger = logging.getLogger("cvsmith.parsing")

router = APIRouter(prefix="/api/cv", tags=["cv"])


@router.post("/upload", response_model=CVOut, status_code=status.HTTP_201_CREATED)
async def upload_cv(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageService = Depends(get_storage),
    enqueue: ParseQueue = Depends(get_parse_queue),
):
    max_size = get_settings().MAX_UPLOAD_SIZE
    # Read at most max+1 bytes so oversized bodies are not fully buffered.
    data = await file.read(max_size + 1)
    cv = cv_service.save_upload(
        db, storage, user, file.filename or "", file.content_type, data
    )
    # Parsing runs in the background worker; the upload response does not wait for it.
    try:
        await run_in_threadpool(enqueue, cv.id, cv.raw_upload_path)
    except Exception:
        logger.exception("Could not queue parsing for CV %s", cv.id)
        cv.parsing_status = "failed"
        cv.parsing_error = "We could not start processing your CV. Please try uploading it again."
        cv.parsing_parts = {part: "failed" for part in PARSING_PARTS}
        db.commit()
    event_service.record(db, user.id, "cv_uploaded", {"file_type": PurePosixPath(cv.raw_upload_path).suffix})
    return cv


@router.get("", response_model=CVOut)
def get_cv(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cv = cv_service.get_cv(db, user)
    if cv is None:
        raise errors.not_found("No CV uploaded yet.")
    return cv


@router.patch("", response_model=CVOut)
def save_cv(body: CVSave, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cv = cv_service.save_content(db, user, body.content, body.applied_parts)
    if body.edited:
        event_service.record(db, user.id, "first_edit")
    return cv


@router.patch("/privacy", response_model=CVOut)
def set_privacy(body: PrivacyIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return cv_service.set_privacy(db, user, body.privacy)


def _saved_cv(db: Session, user: User):
    cv = cv_service.get_cv(db, user)
    if cv is None or not cv.content:
        raise errors.not_found("There is nothing to download yet. Add your details first.")
    return cv


def _attachment(filename: str) -> str:
    ascii_name = filename.encode("ascii", "ignore").decode() or "CV"
    return f'attachment; filename="{ascii_name}"; filename*=UTF-8\'\'{quote(filename)}'


@router.get("/download")
def download_pdf(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    renderer: PdfRenderer = Depends(get_pdf_renderer),
):
    """The saved canvas as a PDF in the Classic template. Free for every plan."""
    cv = _saved_cv(db, user)
    try:
        # A sync route runs in a worker thread, so rendering (1-2 s) never blocks the loop.
        pdf = renderer.render(cv.content)
    except PdfError:
        raise errors.pdf_failed()
    event_service.record(db, user.id, "pdf_downloaded")
    return Response(pdf, media_type="application/pdf", headers={
        "Content-Disposition": _attachment(export_service.download_name(cv.content, "pdf")),
        "Cache-Control": "no-store",
    })


@router.get("/export")
def export_json(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The saved canvas as JSON Resume. One bought export per download; given back if it fails."""
    cv = _saved_cv(db, user)
    if not credits_service.spend(db, user, "export", "export"):
        event_service.record(db, user.id, "payment_prompt_shown", {"item": "export"})
        raise errors.payment_required("export")
    try:
        resume = resume_service.export(
            cv.resume, cv.privacy, as_utc(cv.content_updated_at or cv.created_at or utcnow()).isoformat())
        body = json.dumps(resume, indent=2, ensure_ascii=False)
    except Exception:
        credits_service.give_back(db, user, "export")
        raise
    event_service.record(db, user.id, "json_exported")
    return Response(body, media_type="application/json", headers={
        "Content-Disposition": _attachment(export_service.download_name(cv.content, "json")),
        "Cache-Control": "no-store",
    })


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def delete_cv(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageService = Depends(get_storage),
):
    """Delete the CV: canvas, parsed data and the uploaded file. The account stays."""
    account_service.delete_cv(db, storage, user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
