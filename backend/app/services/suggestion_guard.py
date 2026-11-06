"""Names in a suggestion that the CV does not contain (skills, employers, people).

Contract: docs/API_CONTRACT.md, "Suggestion guard: missing details". A suggestion is never rejected
for this; the user is asked to add the detail to the CV first. The evaluation runner uses the same rule.
"""
import json
import re
from typing import List, Optional

WORD = re.compile(r"[A-Za-z][A-Za-z0-9+#./&-]*")
# A spaced dash also starts a new part: "Client: Telstra - Led the work" begins its part with "Led".
SENTENCE_BREAK = re.compile(r"[!?;:\n•]+|\.(?=\s|$)|\s[-–—]\s")  # a dot inside "ASP.NET" does not end a part
EXPANSION = re.compile(r"((?:[A-Za-z][A-Za-z-]*\s+){1,8}[A-Za-z][A-Za-z-]*)\s*\(([A-Za-z]{2,8})\)")
ACRONYM_FIRST = re.compile(r"\b([A-Za-z]{2,8})\s*\(((?:[A-Za-z][A-Za-z-]*\s+){1,8}[A-Za-z][A-Za-z-]*)\)")


def unlisted_capitalised(suggested: str, original: str, cv: Optional[dict]) -> List[str]:
    """Capitalised words in the suggestion that the candidate never wrote: a skill, employer or name we
    would be inventing. The first word of each sentence or bullet is skipped (it is capitalised anyway)."""
    corpus = " ".join([original or "", json.dumps(cv or {}, ensure_ascii=False)])
    known = set(WORD.findall(corpus.lower()))
    # House style rule 9: an acronym the CV uses may be spelled out, e.g. "Production Part Approval
    # Process (PPAP)". The words of such an expansion are not new.
    expansions = set()
    for match in EXPANSION.finditer(suggested):  # "Words (ACR)"
        if match.group(2) in known or match.group(2).lower() in known:
            expansions.update(WORD.findall(match.group(1)))
    for match in ACRONYM_FIRST.finditer(suggested):  # "ACR (Words)"
        if match.group(1) in known or match.group(1).lower() in known:
            expansions.update(WORD.findall(match.group(2)))
    unlisted = []
    for segment in SENTENCE_BREAK.split(suggested):
        words = WORD.findall(segment)
        for word in words[1:]:
            if "/" in word and all(part.lower() in known for part in word.split("/") if part):
                continue  # "VB/ASP.NET": words the CV has, joined with a slash
            if word[0].isupper() and len(word) > 1 and word.lower() not in known and word not in unlisted \
                    and word not in expansions:
                unlisted.append(word)
    return unlisted


NUMBER = re.compile(r"\d[\d,.]*")


def _numbers(text: str) -> List[str]:
    """Numbers as digits only, so "5,000+" and "5000" are the same figure."""
    found = [n.replace(",", "").rstrip(".") for n in NUMBER.findall(text or "")]
    return list(dict.fromkeys(n for n in found if n))


def _names(text: str) -> List[str]:
    """Capitalised words that are not the first of their sentence or bullet (an employer, client, product or skill)."""
    found: List[str] = []
    for segment in SENTENCE_BREAK.split(text or ""):
        words = WORD.findall(segment)
        found += [w for w in words[1:] if w[0].isupper() and len(w) > 2]
    return list(dict.fromkeys(w.lower() for w in found))


def unsupported_numbers(suggested: str, *sources: str) -> List[str]:
    """Numbers in the suggestion that none of the sources (the user's answers, the CV text) contain."""
    known = " ".join(sources).replace(",", "")
    return [n for n in _numbers(suggested) if n not in known]


def drops_details(original: str, suggested: str, field: str) -> bool:
    """True when a rewrite has lost much of what the text said: half or more of its numbers are gone (at least two),
    or a third or more of its names are gone (at least two), or a job or project description is now under 60% of its
    length. House-style rule 11: never lose a fact. A rewrite like that is never offered to the user."""
    kept = (suggested or "").lower()
    kept_digits = kept.replace(",", "")
    numbers = _numbers(original)
    lost_numbers = [n for n in numbers if n not in kept_digits]
    if len(lost_numbers) >= 2 and len(lost_numbers) / len(numbers) >= 0.5:
        return True
    names = _names(original)
    lost_names = [n for n in names if n not in kept]
    if len(lost_names) >= 2 and len(lost_names) / len(names) >= 0.3:
        return True
    if field in ("experience", "projects"):
        before, after = len(original.split()), len((suggested or "").split())
        return before >= 30 and after < 0.6 * before
    return False
