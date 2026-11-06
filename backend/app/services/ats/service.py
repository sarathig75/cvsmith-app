"""The ATS score of the working CV (computed on read from it and the layout of its generated PDF).

Contract: docs/API_CONTRACT.md ("Dashboard", "ATS format score"); rules: docs/ATS_FRAMEWORK.md.
Scoring never breaks the caller: a failure leaves the layout checks out (not applicable) or the
score empty, and is logged.
"""
import hashlib
import json
import logging
from datetime import date
from pathlib import PurePosixPath
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.models.cv import CV
from app.services import learning_service
from app.services.ats import facts as facts_mod
from app.services.ats import layout as layout_mod
from app.services.ats.score import ScoreResult, score_mode_a
from app.services.pdf_service import PdfError, PdfRenderer
from app.services.storage_service import StorageService

logger = logging.getLogger("cvsmith.ats")


def _record_unmatched(db: Session, result: ScoreResult) -> None:
    for kind, term in result.unmatched:
        learning_service.record_unmatched(db, kind, term)


def content_hash(content: Dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(content, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def record_upload_terms(db: Session, storage: StorageService, cv: CV, upload_key: str) -> None:
    """Score the uploaded file just parsed, only to record the terms the checks did not know (once per upload, not on
    every read). No score is kept: the "before" number of a session is the score when the session began."""
    try:
        data = storage.read(upload_key)
        layout = layout_mod.from_file(data, PurePosixPath(upload_key).suffix.lower())
        content = cv.content
        if content:
            _record_unmatched(db, score_mode_a(facts_mod.from_content(content), layout))
    except Exception:  # noqa: BLE001 - the CV is parsed either way
        db.rollback()
        logger.exception("CV %s: could not record the unmatched terms", cv.id)


def after_layout(db: Session, cv: CV, renderer: PdfRenderer) -> Optional[Dict[str, Any]]:
    """Layout facts of the PDF made from the working CV, kept until the content changes. None when there is no
    content yet or no PDF could be made."""
    content = cv.content
    if not content:
        return None
    digest = content_hash(content)
    cached = cv.ats_layout_after
    if cached and cached.get("hash") == digest:
        return cached.get("layout")
    try:
        layout = layout_mod.from_pdf(renderer.render(content))
    except PdfError:
        logger.warning("CV %s: PDF for the ATS score could not be made", cv.id)
        return None
    if layout is not None:
        cv.ats_layout_after = {"hash": digest, "layout": layout}
        db.commit()
    return layout


def current_score(db: Session, cv: CV, renderer: PdfRenderer, today: Optional[date] = None) -> Optional[Dict[str, Any]]:
    """Mode A score of the working CV (the parsed upload until the user edits it)."""
    content = cv.content
    if not content:
        return None
    try:
        layout = after_layout(db, cv, renderer)
        return score_mode_a(facts_mod.from_content(content), layout, today).public()
    except Exception:  # noqa: BLE001
        logger.exception("CV %s: could not compute the ATS score", cv.id)
        return None


def preview(content: Dict[str, Any], changes: list, layout: Optional[Dict[str, Any]] = None,
            today: Optional[date] = None) -> Dict[str, Any]:
    """The Mode A score of `content` now and with the changed texts in it, both with the same `layout` (the saved CV's
    layout facts, so the score is on the same scale as the one shown: without them fewer checks apply and every point
    counts for more). Nothing is saved and no unmatched term is recorded."""
    after = facts_mod.apply_texts(content, changes)

    def brief(c: Dict[str, Any]) -> Dict[str, Any]:
        res = score_mode_a(facts_mod.from_content(c), layout, today)
        return {"score": res.score,
                "checks": [{"id": x["id"], "passed": x["passed"], "points": x["points"]} for x in res.checks]}

    now, then = brief(content), brief(after)
    return {"score_now": now["score"], "score_after": then["score"],
            "checks_now": now["checks"], "checks_after": then["checks"]}
