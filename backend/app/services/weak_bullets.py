"""The bullets that still hold back the wording checks, for the guided "Improve your job descriptions" questions.

The checks A6 (opening verbs), A8 (filler), A9 (15 to 30 words) and A10 (one verb opens at most four bullets) are each
about the CV as a whole, and pass when most bullets are fine. A bullet is listed only for a check that is failing, so
fixing it can earn points; a CV whose checks all pass lists none. Free: no AI is involved."""
from collections import Counter
from typing import Any, Dict, List

from app.services.ats import facts as facts_mod
from app.services.ats import text as tx
from app.services.ats.facts import bullets_of
from app.services.ats.score import _a6, _a8, _a9, _a10

FIELDS = ("experience", "projects")
MIN_WORDS, MAX_WORDS, VERB_LIMIT = 15, 30, 4


def _failing(content: Dict[str, Any]) -> Dict[str, bool]:
    f = facts_mod.from_content(content)
    out = {}
    for cid, fn in (("A6", _a6), ("A8", _a8), ("A9", _a9), ("A10", _a10)):
        frac = fn(f, None, None)[0]
        out[cid] = frac is not None and frac < 1.0
    return out


def weak_bullets(content: Dict[str, Any]) -> List[Dict[str, Any]]:
    """[{field, entry_id, text, kinds, reasons}] in CV order, only for bullets that fail a failing check."""
    if not isinstance(content, dict):
        return []
    failing = _failing(content)
    if not any(failing.values()):
        return []
    opened = Counter(w for w in (tx.opening_word(b) for b in facts_mod.from_content(content).bullets) if w)
    seen: Counter = Counter()  # how many bullets each verb has opened so far, in CV order
    out: List[Dict[str, Any]] = []
    for field in FIELDS:
        for entry in content.get(field) or []:
            if not isinstance(entry, dict) or not isinstance(entry.get("description"), str):
                continue
            for bullet in bullets_of(entry["description"]):
                word = tx.opening_word(bullet)
                if word:
                    seen[word] += 1
                kinds: List[str] = []
                reasons: List[str] = []
                n = tx.word_count(bullet)
                if failing["A9"] and n < MIN_WORDS:
                    kinds.append("short")
                    reasons.append(f"Only {n} words. Bullets work best at {MIN_WORDS} to {MAX_WORDS} words.")
                elif failing["A9"] and n > MAX_WORDS:
                    kinds.append("long")
                    reasons.append(f"{n} words. Bullets work best at {MIN_WORDS} to {MAX_WORDS} words.")
                found = tx.filler_found([bullet]) if failing["A8"] else []
                if found:
                    kinds.append("filler")
                    reasons.append("Filler words: " + ", ".join(f"'{p}'" for p in found) + ".")
                if failing["A6"] and word and not tx.is_strong_verb(word):
                    kinds.append("verb")
                    reasons.append(f"Starts with '{word.capitalize()}', which our checks do not count as an action "
                                   f"verb. A verb such as Led, Built or Managed would, where it says the same thing.")
                if failing["A10"] and word and opened[word] > VERB_LIMIT and seen[word] > VERB_LIMIT:
                    kinds.append("repeat")
                    reasons.append(f"'{word.capitalize()}' already opens {VERB_LIMIT} bullets in your CV (the most "
                                   f"the check likes).")
                if kinds:
                    out.append({"field": field, "entry_id": entry.get("id"), "text": bullet,
                                "kinds": kinds, "reasons": reasons})
    return out
