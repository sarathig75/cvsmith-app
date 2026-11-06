"""The dashboard state. Contract: docs/API_CONTRACT.md."""
from typing import Optional

from app.models.cv import CV


def state_of(cv: Optional[CV]) -> str:
    if cv is None:
        return "no_cv"
    if cv.content_updated_at:  # the user has saved edits: always ready
        return "ready"
    if cv.parsing_status in ("pending", "in_progress"):
        return "parsing"
    if cv.parsing_status == "failed":
        return "needs_details"
    return "ready"
