"""The download file name. The JSON Resume export itself is `resume.export` (stage 8: one stored CV)."""
import re
from typing import Any, Dict, Optional


def _s(v: Any) -> str:
    return v.strip() if isinstance(v, str) else ""


def download_name(content: Optional[Dict[str, Any]], ext: str) -> str:
    """'Jane Doe CV.pdf'; letters, digits, spaces and a few safe marks only."""
    p = (content or {}).get("personal")
    name = _s(p.get("name")) if isinstance(p, dict) else ""
    safe = re.sub(r"[^\w .'-]", "", name, flags=re.UNICODE).strip(" .")[:80]
    return f"{safe} CV.{ext}" if safe else f"CV.{ext}"
