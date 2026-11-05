from collections import Counter

from app.services import suggestion_quality as q
from app.services.suggestion_service import write_checked
from tests.test_suggestions import FakeWriter

LONG_BULLET = (
    "Delivered the enterprise dealer portal on Adobe Experience Manager for about 150 dealer locations, "
    "with responsive design and a reusable component-based architecture for global reuse."
)  # 24 words
SECOND = (
    "Managed digital programs for Network Rail across the UK delivery platform and reported on progress to "
    "senior leadership every single week of the year."
)
TEXT = "\n".join([f"• {LONG_BULLET}", f"• {SECOND}"])
SHORT = "\n".join(["• Delivered the dealer portal.", "• Built the component library.", "• Managed digital programs."])


def test_a_description_is_told_what_the_rest_of_the_cv_already_opens_with():
    own = "• Led the program for the new business unit"
    three = "\n".join(f"• Led the {n} program for the global business unit" for n in "abc")
    cv = {"experience": [
        {"title": "A", "company": "X", "description": three},
        {"title": "B", "company": "Y",
         "description": "• Led another program for a regional business unit\n• Built a thing"},
        {"title": "C", "company": "Z", "description": own},
    ]}
    elsewhere = q.verbs_elsewhere(own, cv)
    assert elsewhere["led"] == 4 and elsewhere["built"] == 1  # this description's own bullet is not counted
    note = q.verb_note(elsewhere)
    assert "Led: used 4 times in the rest of the CV, so at most 0 more here" in note and "Built" not in note
    assert q.context_for("• x", "summary", cv) == {}  # only jobs and projects


def test_the_problems_name_fragments_extra_bullets_and_over_used_verbs():
    notes = q.problems(TEXT, SHORT, "experience", Counter())
    assert any("under 15 words" in n for n in notes)
    five = "\n".join(
        f"• Led the program number {i} for the regional business unit and its partner teams worldwide today"
        for i in range(3))
    notes = q.problems(five, five + "\n• Led one more", "experience", Counter({"led": 3}))
    assert any("Do not add bullets" in n for n in notes) and any("Led" in n for n in notes)
    assert q.problems(TEXT, TEXT, "experience", Counter()) == []
    assert q.problems(TEXT, SHORT, "summary", Counter()) == []


class Fragmenting(FakeWriter):
    """Answers with short fragments until it is told about the problem, then with the text kept whole."""

    def write(self, field, text, context):
        self.calls.append((field, text, context))
        return (text if context.get("retry_note") else SHORT), True


def test_a_rewrite_that_breaks_bullets_into_fragments_is_asked_again_with_the_problem_named():
    w = Fragmenting()
    out = write_checked(w, "experience", TEXT, {})
    assert len(w.calls) == 2 and "under 15 words" in w.calls[1][2]["retry_note"]
    assert out == TEXT


def test_a_rewrite_that_stays_worse_is_not_offered():
    w = FakeWriter(suggested=SHORT, changed=True)  # always fragments
    assert write_checked(w, "experience", TEXT, {}) == TEXT
    assert len(w.calls) == 2


def test_an_already_good_rewrite_costs_one_call():
    better = TEXT.replace("Delivered", "Built", 1)
    w = FakeWriter(suggested=better, changed=True)
    assert write_checked(w, "experience", TEXT, {}) == better and len(w.calls) == 1
