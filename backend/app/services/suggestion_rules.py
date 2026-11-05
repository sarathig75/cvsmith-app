"""Rule-based suggestions: fixes that need no AI, tried before a Claude call (SUGGESTION_RULES_FIRST).

Only job and project descriptions, and only a few mechanical fixes (house-style rules 5, 12 and 15):
  - "Responsible for managing X" / "I was in charge of leading X"  ->  "Managed X"
  - a leading "I" before a listed verb ("I led X")                 ->  "Led X"
  - tense of the first verb: a past role takes the past tense ("Manage X" -> "Managed X"); a current
    role is only changed from "Managing"/"Manages" to "Manage" (a past-tense bullet in a current role is left)
Nothing else is rewritten and no word is added, so no fact can change.

The result is trusted only when every bullet then passes the same checks the ATS score uses: a listed
action verb first, no filler phrase, 15 to 30 words. If any bullet still fails, `apply` returns None and
the AI writes the suggestion as before. A text where every bullet already passes is "no change needed"
without an AI call.
"""
import re
from dataclasses import dataclass
from typing import Dict, Optional

from app.services.ats import text as tx
from app.services.ats.facts import BULLET

FIELDS = ("experience", "projects")
MIN_WORDS, MAX_WORDS = 15, 30

# Base form of each listed (past-tense) action verb. A test checks that every listed verb is here.
_BASE = dict(
    accelerated="accelerate", achieved="achieve", administered="administer", advised="advise",
    analysed="analyse", architected="architect", assessed="assess", audited="audit", automated="automate",
    built="build", coached="coach", collaborated="collaborate", conducted="conduct", configured="configure",
    consolidated="consolidate", coordinated="coordinate", created="create", cut="cut", defined="define",
    delivered="deliver", deployed="deploy", designed="design", developed="develop", directed="direct",
    documented="document", drove="drive", eliminated="eliminate", engineered="engineer",
    established="establish", evaluated="evaluate", executed="execute", expanded="expand", facilitated="facilitate",
    forecast="forecast",
    generated="generate", grew="grow", hosted="host", identified="identify", implemented="implement",
    improved="improve",
    increased="increase", initiated="initiate", integrated="integrate", introduced="introduce",
    launched="launch", led="lead", maintained="maintain", managed="manage", mentored="mentor",
    migrated="migrate", modernised="modernise", monitored="monitor", negotiated="negotiate",
    onboarded="onboard", optimised="optimise", orchestrated="orchestrate", organised="organise",
    oversaw="oversee", owned="own", partnered="partner", piloted="pilot", planned="plan",
    prepared="prepare", presented="present", processed="process", produced="produce", progressed="progress",
    reconciled="reconcile", recruited="recruit", redesigned="redesign", reduced="reduce",
    resolved="resolve", restructured="restructure", reviewed="review", saved="save", scaled="scale",
    secured="secure", served="serve", setup="setup", simplified="simplify", spearheaded="spearhead",
    standardised="standardise",
    streamlined="streamline", supervised="supervise", tested="test", trained="train",
    transformed="transform", validated="validate", wrote="write",
)
# "setup" has no one-word gerund ("setting up"), so it is never converted from "Responsible for setting up ..."
_GERUND_OVERRIDE = {"plan": "planning", "cut": "cutting", "setup": "setuping"}


def _gerund(base: str) -> str:
    if base in _GERUND_OVERRIDE:
        return _GERUND_OVERRIDE[base]
    if base.endswith("e") and not base.endswith("ee"):
        return base[:-1] + "ing"
    return base + "ing"


def _third_person(base: str) -> str:
    if base.endswith("y") and base[-2] not in "aeiou":
        return base[:-1] + "ies"
    return base + ("es" if base.endswith(("s", "sh", "ch", "x", "z")) else "s")


# Any form of a listed verb -> (past, base). Forms shared by two tenses (cut, forecast) are left out:
# they cannot be told apart, so they are never converted.
_FORMS: Dict[str, tuple] = {}
for _past, _base in _BASE.items():
    for _form in (_past, _base, _gerund(_base), _third_person(_base)):
        _FORMS.setdefault(_form, (_past, _base))
_GERUNDS = {_gerund(b): (p, b) for p, b in _BASE.items()}

_RESPONSIBLE = re.compile(
    r"^(?:I\s+(?:am|was|have been|had been)\s+)?(?:responsible\s+for|in\s+charge\s+of|tasked\s+with)\s+(\w+)\s*",
    re.I,
)
_FIRST_PERSON = re.compile(r"^I\s+(\w+)\s*", re.I)


@dataclass
class RuleOutcome:
    text: str
    changed: bool


def _fix_bullet(bullet: str, role_current: Optional[bool]) -> str:
    """One bullet (no marker) after the mechanical fixes; unchanged when none applies."""
    m = _RESPONSIBLE.match(bullet)
    if m and m.group(1).lower() in _GERUNDS and role_current is not None:
        past, base = _GERUNDS[m.group(1).lower()]
        return _capital((base if role_current else past) + " " + bullet[m.end():]).strip()
    m = _FIRST_PERSON.match(bullet)
    if m and m.group(1).lower() in _FORMS:
        bullet = _capital(bullet[m.start(1):])
    word = re.match(r"\w+", bullet)
    if not word or word.group(0).lower() not in _FORMS:
        return bullet
    form = word.group(0).lower()
    past, base = _FORMS[form]
    if role_current is False and form != past:
        return _capital(past) + bullet[word.end():]
    if role_current is True and form in (_gerund(base), _third_person(base)) and form != base:
        return _capital(base) + bullet[word.end():]
    return bullet


def _capital(text: str) -> str:
    return text[:1].upper() + text[1:]


def _passes(bullet: str) -> bool:
    return (tx.is_strong_verb(tx.first_word(bullet)) and tx.filler_count(bullet) == 0
            and not re.match(r"I\s", bullet) and MIN_WORDS <= tx.word_count(bullet) <= MAX_WORDS)


def apply(field: str, text: str, role_current: Optional[bool] = None) -> Optional[RuleOutcome]:
    """The rule-based answer, or None when the AI should write the suggestion."""
    if field not in FIELDS or not text.strip():
        return None
    out, fixed_all = [], True
    for line in text.splitlines():
        if not line.strip():
            out.append(line)
            continue
        marker = BULLET.match(line)
        prefix = line[:marker.end()] if marker else line[:len(line) - len(line.lstrip())]
        bullet = line[len(prefix):].strip()
        fixed = _fix_bullet(bullet, role_current)
        if not _passes(fixed):
            fixed_all = False
            break
        out.append(prefix + fixed)
    if not fixed_all:
        return None
    result = "\n".join(out)
    return RuleOutcome(text=result, changed=result.split() != text.split())
