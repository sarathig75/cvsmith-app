"""Withholds the details of an ATS score from users without suggestion credits
(docs/API_CONTRACT.md, "ATS score for users without credits").

The score, the group bars and the issue count per group stay free. The issues are named (their labels) with the most
they could add in total, so the user sees what is wrong at a high level. Which bullets, the exact change and the fix
text are for users with credits and are never sent: the lock is applied on the server, so the page source holds nothing
more than the screen shows.
"""
from typing import Any, Dict, Optional


def _gain(check: Dict[str, Any]) -> float:
    return max(float(check.get("max", 0)) - float(check.get("points", 0)), 0.0)


def _teaser(score: Dict[str, Any]) -> Dict[str, Any]:
    failing = [c for c in score.get("checks", []) if not c.get("passed")]
    labels = {g["key"]: g["label"] for g in score.get("groups", [])}
    items = [
        {"label": str(c.get("label") or c.get("id")), "group": labels.get(c.get("group") or "")}
        for c in sorted(failing, key=_gain, reverse=True)
    ]
    # Score points, not check points: the score is earned over available, times 100 (API contract, "Score points").
    total = sum(float(c.get("max", 0)) for c in score.get("checks", []))
    points = round(sum(_gain(c) for c in failing) / total * 100) if total else 0
    return {"issues": len(failing), "points": points, "items": items}


def apply(score: Optional[Dict[str, Any]], unlocked: bool) -> Optional[Dict[str, Any]]:
    """The score as the user may see it."""
    if score is None:
        return None
    if unlocked:
        return {**score, "details_locked": False, "teaser": None}
    return {**score, "checks": [], "first_fix": None, "details_locked": True, "teaser": _teaser(score)}
