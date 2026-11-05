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


def test_the_writer_is_told_which_bullets_are_outside_15_to_30_words():
    long = "• " + " ".join(["word"] * 35)
    text = "\n".join([long, "• Led a team", f"• {LONG_BULLET}"])
    note = q.length_note(text)
    assert "bullet 1 has 35" in note and "bullet 2 has 3" in note and "bullet 3" not in note
    assert q.length_note(TEXT) == ""
    assert q.context_for(text, "experience", None)["length_note"] == note


def test_a_bullet_over_30_words_may_be_split_in_two_but_nothing_else_adds_bullets():
    long = "• " + " ".join(["word"] * 40)
    old = f"{long}\n• {LONG_BULLET}"
    halves = "\n".join(["• " + " ".join(["word"] * 20)] * 2 + [f"• {LONG_BULLET}"])
    assert q.problems(old, halves, "experience", Counter()) == []
    assert not q.worse(old, halves, "experience")
    four = halves + "\n• " + " ".join(["word"] * 20)
    assert q.worse(old, four, "experience")


def test_a_better_but_still_short_rewrite_is_asked_again():
    old = "\n".join(["• Led it", "• Ran it", "• Built it", f"• {LONG_BULLET}"])
    better = "\n".join(["• Led it and ran it", "• Built it", "• Built it again", f"• {LONG_BULLET}"])
    assert any("under 15 words" in n for n in q.problems(old, better, "experience", Counter()))


def test_the_verb_after_a_client_name_and_dash_is_not_a_new_name():
    from app.services.ats import text as tx
    from app.services.suggestion_guard import unlisted_capitalised
    old = "• Client: Telstra, Australia - Project Manager for support of the VB/.NET portal"
    new = "• Client: Telstra, Australia - Directed support of the VB/.NET portal"
    assert unlisted_capitalised(new, old, None) == []
    assert tx.opening_word(new.lstrip("• ")) == "directed"
    assert tx.opening_word("Client: Etihad, Abu Dhabi - Worked as Technology Lead") == "worked"
    assert tx.opening_word("Nissan portal: Delivered the work - saved time") == "delivered"


def test_filler_left_in_a_rewrite_is_named_to_the_writer():
    old = "• Led the migration of content from various sources to various target environments for the program"
    notes = q.problems(old, old, "experience", Counter())
    assert any("'various'" in n for n in notes)
    clean = old.replace("various", "multiple")
    assert not any("filler" in n for n in q.problems(old, clean, "experience", Counter()))


def test_words_the_cv_has_joined_by_a_slash_are_not_new_names():
    from app.services.suggestion_guard import unlisted_capitalised
    assert unlisted_capitalised("• Led VB/ASP.NET support", "• Worked with VB and ASP.NET support", None) == []
    assert unlisted_capitalised("• Led support. Used Kubernetes", "• Led support", None) == ["Kubernetes"]
