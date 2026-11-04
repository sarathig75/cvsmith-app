"""Withholds the details of an ATS score from users without suggestion credits
(docs/API_CONTRACT.md, "ATS score for users without credits").

The score, the group bars and the issue count per group stay free. The list of failing checks, the fix texts and the
first fix are replaced by a teaser: numbers, the first few words of the biggest fix (the rest is never sent) and, if
there is one, the free sample fix (the date format). The lock is applied on the server, so the page source holds
nothing more than the screen shows.
"""
from typing import Any, Dict, Optional

PREVIEW_WORDS = 7
FREE_FIX_KIND = "dates_format"


def _gain(check: Dict[str, Any]) -> float:
    return max(float(check.get("max", 0)) - float(check.get("points", 0)), 0.0)


def _teaser(score: Dict[str, Any]) -> Dict[str, Any]:
    failing = [c for c in score.get("checks", []) if not c.get("passed")]
    free = [c for c in failing if c.get("fix_kind") == FREE_FIX_KIND]
    paid = [c for c in failing if c.get("fix_kind") != FREE_FIX_KIND and c.get("fix")]
    biggest = max(paid, key=_gain) if paid else None
    labels = {g["key"]: g["label"] for g in score.get("groups", [])}
    return {
        "issues": len(failing),
        "points": round(sum(_gain(c) for c in failing)),
        "group": labels.get((biggest or {}).get("group") or "", None) if biggest else None,
        "fix_points": round(_gain(biggest)) if biggest else 0,
        "fix_preview": " ".join(str(biggest["fix"]).split()[:PREVIEW_WORDS]) if biggest else None,
        "free_fix": FREE_FIX_KIND if free else None,
    }


def apply(score: Optional[Dict[str, Any]], unlocked: bool) -> Optional[Dict[str, Any]]:
    """The score as the user may see it."""
    if score is None:
        return None
    if unlocked:
        return {**score, "details_locked": False, "teaser": None}
    return {**score, "checks": [], "first_fix": None, "details_locked": True, "teaser": _teaser(score)}
