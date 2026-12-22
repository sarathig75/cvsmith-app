"""Does a rewritten job or project description meet the ATS checks it is meant to improve?

The checks look at the bullets of every job and project (docs/ATS_RULES.md): A9 wants 15 to 30 words per bullet,
A10 wants no verb to open more than four bullets in the whole CV, A7 wants numbers in the achievements. A suggestion
is written for one description, so it is told what the rest of the CV does and is checked afterwards. Found with a real
CV: the suggestions split 15 bullets into 20 short ones, kept "Led" five times, and lowered the score.
"""
from collections import Counter
from typing import Dict, List, Optional

from app.services.ats import facts as facts_mod
from app.services.ats import text as tx
from app.services.ats import facts as ats_facts
from app.services.ats.score import LABELS, SUMMARY_MAX_WORDS, score_mode_a
from app.services.ats.facts import bullets_of

FIELDS = ("experience", "projects")
MIN_WORDS, MAX_WORDS = 15, 30
VERB_LIMIT = 4  # A10: a verb may open at most this many bullets in the whole CV
GOOD_SHARE = 0.8  # A9: full marks when this share of the bullets is 15 to 30 words


SUMMARY_TARGET_WORDS = 85  # asked for, so a rewrite that lands a little high is still within the limit
SUMMARY_MIN_WORDS = 25  # a shortened summary that is shorter than this has lost too much


def summary_words(text: str) -> int:
    return tx.word_count(text or "")


def shortening(original: str, field: str) -> bool:
    """True for a summary that is over the limit: the rewrite has to be shorter, so it may leave details out."""
    return field == "summary" and summary_words(original) > SUMMARY_MAX_WORDS


def _share_in_range(bullets: List[str]) -> float:
    if not bullets:
        return 1.0
    return sum(1 for b in bullets if MIN_WORDS <= tx.word_count(b) <= MAX_WORDS) / len(bullets)


def allowed_bullets(old: List[str]) -> int:
    """A description may keep its bullet count, plus one for each bullet over 30 words (that one may be split in two).
    Short bullets are joined elsewhere, so the CV as a whole does not gain bullets."""
    return len(old) + sum(1 for b in old if tx.word_count(b) > MAX_WORDS)


def length_note(text: str) -> str:
    """Which bullets of this description are outside 15 to 30 words (numbers only), for the writer. Empty if none."""
    bullets = bullets_of(text)
    short = [(i, tx.word_count(b)) for i, b in enumerate(bullets, 1) if tx.word_count(b) < MIN_WORDS]
    long = [(i, tx.word_count(b)) for i, b in enumerate(bullets, 1) if tx.word_count(b) > MAX_WORDS]
    if not short and not long:
        return ""
    lines = []
    if long:
        lines.append("Over %d words (tighten to %d or fewer, or split into two bullets of at least %d words each): %s"
                     % (MAX_WORDS, MAX_WORDS, MIN_WORDS, ", ".join(f"bullet {i} has {n}" for i, n in long)))
    if short:
        lines.append("Under %d words (join with a related bullet from this description, or write out in full from "
                     "facts already there): %s" % (MIN_WORDS, ", ".join(f"bullet {i} has {n}" for i, n in short)))
    return "<bullet_lengths>\n" + "\n".join(lines) + "\n</bullet_lengths>"


def verbs_elsewhere(text: str, cv_content: Optional[dict]) -> Counter:
    """How often each opening verb is used by the bullets of the rest of the CV (this description left out)."""
    everything = Counter(tx.opening_word(b) for b in facts_mod.from_content(cv_content).bullets)
    own = Counter(tx.opening_word(b) for b in bullets_of(text))
    return everything - own


def verb_note(elsewhere: Counter) -> str:
    """The limits to give the writer: how many more bullets each over-used verb may open here."""
    used = [(v, n) for v, n in elsewhere.most_common() if v and n >= 2]
    if not used:
        return ""
    lines = [f"{v.capitalize()}: used {n} times in the rest of the CV, so at most {max(VERB_LIMIT - n, 0)} more here"
             for v, n in used]
    return ("<verb_limits>\nNo verb may open more than %d bullets in the whole CV. Choose other listed verbs where a "
            "limit is reached:\n%s\n</verb_limits>" % (VERB_LIMIT, "\n".join(lines)))


def problems(original: str, suggested: str, field: str, elsewhere: Counter) -> List[str]:
    """What is wrong with a rewrite for the ATS checks, as notes to give the writer. Empty when it is fine."""
    if field == "summary":
        n = summary_words(suggested)
        if n > SUMMARY_MAX_WORDS:
            return [f"The summary has {n} words. It must have {SUMMARY_MAX_WORDS} or fewer, so write about "
                    f"{SUMMARY_TARGET_WORDS}: leave out the least important details, keep the strongest claims, names "
                    f"and numbers, and add nothing."]
        if shortening(original, field) and n < SUMMARY_MIN_WORDS:
            return [f"The summary has only {n} words. Keep the strongest claims, names and numbers: use up to "
                    f"{SUMMARY_MAX_WORDS} words."]
        return []
    if field not in FIELDS:
        return []
    old, new = bullets_of(original), bullets_of(suggested)
    notes: List[str] = []
    if len(new) > allowed_bullets(old):
        notes.append(
            f"You made {len(new)} bullets from {len(old)}. Do not add bullets: keep the same number or fewer "
            f"(a bullet over {MAX_WORDS} words may be split into two of at least {MIN_WORDS} words).")
    new_share = _share_in_range(new)
    if new_share < GOOD_SHARE:
        short = [b for b in new if tx.word_count(b) < MIN_WORDS]
        long = [b for b in new if tx.word_count(b) > MAX_WORDS]
        notes.append(
            f"{len(short)} bullets are under {MIN_WORDS} words and {len(long)} are over {MAX_WORDS}. "
            f"Every bullet must be {MIN_WORDS} to {MAX_WORDS} words: join a short bullet with a related one from "
            f"this description, and "
            f"split a long one only if both parts reach {MIN_WORDS} words."
        )
    filler = tx.filler_found(new)
    if filler and len(filler) >= len(tx.filler_found(old)):
        notes.append("These filler words or phrases are still there: " + ", ".join(f"'{f}'" for f in filler)
                     + ". Say what they stand for, using only facts already in the text, or leave them out.")
    mine = Counter(tx.opening_word(b) for b in new)
    before = Counter(tx.opening_word(b) for b in old)
    over = [v for v, n in mine.items() if v and elsewhere[v] + n > VERB_LIMIT and n >= before[v]]
    if over:
        notes.append("These verbs open too many bullets in the CV: " + ", ".join(v.capitalize() for v in over)
                     + ". Open some of those bullets with other listed verbs that say the same thing.")
    return notes


MAX_ANSWER_BULLETS = 6


def answer_problems(suggested: str, elsewhere: Counter) -> List[str]:
    """What is wrong with a description written from the user's answers (there is no earlier text to compare)."""
    new = bullets_of(suggested)
    notes: List[str] = []
    if not new:
        return ["Return bullet points, one per line, each starting with \"• \"."]
    if len(new) > MAX_ANSWER_BULLETS:
        notes.append(f"You wrote {len(new)} bullets. Write at most {MAX_ANSWER_BULLETS}: "
                     "leave out the least important.")
    if _share_in_range(new) < GOOD_SHARE:
        notes.append(f"Every bullet must be {MIN_WORDS} to {MAX_WORDS} words. Join a short bullet with a related one, "
                     f"and use only facts from the answers.")
    filler = tx.filler_found(new)
    if filler:
        notes.append("These filler words are in the text: " + ", ".join(f"'{f}'" for f in filler) + ". Leave them out.")
    mine = Counter(tx.opening_word(b) for b in new)
    over = [v for v, n in mine.items() if v and elsewhere[v] + n > VERB_LIMIT]
    if over:
        notes.append("These verbs open too many bullets in the CV: " + ", ".join(v.capitalize() for v in over)
                     + ". Open some bullets with other listed verbs.")
    return notes


def worse(original: str, suggested: str, field: str) -> bool:
    """A rewrite that adds bullets or lowers the share of 15 to 30 word bullets is never offered (A9 and A7 suffer)."""
    if field == "summary":
        n = summary_words(suggested)
        return n > SUMMARY_MAX_WORDS or (shortening(original, field) and n < SUMMARY_MIN_WORDS)
    if field not in FIELDS:
        return False
    old, new = bullets_of(original), bullets_of(suggested)
    return len(new) > allowed_bullets(old) or _share_in_range(new) < _share_in_range(old) - 1e-9


def summary_note(text: str) -> str:
    return ("<summary_length>\nThis summary has %d words. Shorten it to about %d words, and never more than %d: leave "
            "out the least important details, keep the strongest claims, names and numbers, and add nothing.\n"
            "</summary_length>" % (summary_words(text), SUMMARY_TARGET_WORDS, SUMMARY_MAX_WORDS))


def context_for(text: str, field: str, cv_content: Optional[dict]) -> Dict[str, str]:
    """Extra context for the writer: verb limits and bullets outside 15 to 30 words (jobs and projects only)."""
    if field == "summary":
        return {"length_note": summary_note(text)} if shortening(text, field) else {}
    if field not in FIELDS:
        return {}
    context = {}
    note = verb_note(verbs_elsewhere(text, cv_content))
    if note:
        context["verb_note"] = note
    lengths = length_note(text)
    if lengths:
        context["length_note"] = lengths
    return context


def lowered_checks(
    original: str, suggested: str, field: str, entry_id: Optional[str], cv_content: Optional[dict]
) -> List[str]:
    """The ATS checks a rewrite would make worse, when it makes the score lower overall (the names of the checks that
    went down); empty when the score stays or goes up, or when it cannot be worked out (no saved CV, or no such entry).

    Found by testing: a rewrite that improved the wording of one job dropped numbers from its bullets and the score
    went from 83 to 82, yet it was offered. Compared on points, with no layout, the same for both texts."""
    if not isinstance(cv_content, dict) or original.strip() == suggested.strip():
        return []
    try:
        def points(text: str) -> Dict[str, float]:
            content = ats_facts.apply_texts(cv_content, [{"field": field, "entry_id": entry_id, "text": text}])
            return {c["id"]: c["points"] for c in score_mode_a(ats_facts.from_content(content), None).checks}

        before, after = points(original), points(suggested)
    except Exception:  # noqa: BLE001 - never block a suggestion because the check itself failed
        return []
    if sum(after.values()) >= sum(before.values()) - 0.05:
        return []
    return [LABELS.get(i, i) for i in before if after.get(i, 0) < before[i] - 0.05]


FIX_KINDS = ("short", "long", "filler", "verb", "repeat")


def fix_note(kinds: List[str], role_current: Optional[bool]) -> str:
    """What to fix in a single bullet that was listed for these reasons (GET /api/suggestions/weak-bullets)."""
    wanted = {
        "short": (f"The bullet has fewer than {MIN_WORDS} words. Write it out to {MIN_WORDS} to {MAX_WORDS} words, "
                  "using only facts already in it or in the job title and employer. If that cannot be done without "
                  "adding a fact, leave it as it is."),
        "long": (f"The bullet has more than {MAX_WORDS} words. Shorten it to {MIN_WORDS} to {MAX_WORDS} words, keeping "
                 "every fact, number and name."),
        "filler": ("The bullet uses filler words or phrases (for example 'responsible for', 'worked on', 'worked "
                   "with'). Say what they stand for, using only facts already there."),
        "verb": ("The bullet does not open with one of the listed action verbs. Open it with the listed verb that says "
                 "the same thing. If no listed verb says the same thing without changing what the person did (a "
                 "reporting line, taking over a team), leave the bullet exactly as it is."),
        "repeat": (f"The opening verb is used on more than {VERB_LIMIT} bullets in the CV. Open it with another listed "
                   "verb that says the same thing."),
    }
    lines = [wanted[k] for k in kinds if k in wanted]
    if role_current is True:
        lines.append("This is the current job: the opening verb is in the present tense (Lead, Manage), as in "
                     "house-style rule 15.")
    elif role_current is False:
        lines.append("This is a past job: the opening verb is in the past tense (Led, Managed).")
    if not lines:
        return ""
    return "<fix_this>\nChange only what is named here, and nothing else:\n- " + "\n- ".join(lines) + "\n</fix_this>"


def unfixed(kinds: List[str], suggested: str, elsewhere: Counter) -> List[str]:
    """Which of the reasons a bullet was listed for are still true of the rewrite (empty: all fixed)."""
    new = bullets_of(suggested)
    out: List[str] = []
    if "short" in kinds and any(tx.word_count(b) < MIN_WORDS for b in new):
        out.append("a bullet still has fewer than %d words" % MIN_WORDS)
    if "long" in kinds and any(tx.word_count(b) > MAX_WORDS for b in new):
        out.append("a bullet still has more than %d words" % MAX_WORDS)
    if "filler" in kinds and tx.filler_found(new):
        out.append("filler is still there: " + ", ".join(tx.filler_found(new)))
    words = [tx.opening_word(b) for b in new]
    if "verb" in kinds and any(w and not tx.is_strong_verb(w) for w in words):
        out.append("the bullet does not open with a listed action verb")
    if "repeat" in kinds and any(w and elsewhere[w] + words.count(w) > VERB_LIMIT for w in set(words)):
        out.append("the opening verb is used on too many bullets")
    return out
