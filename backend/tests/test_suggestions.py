import uuid
from datetime import datetime, timezone
from pathlib import Path

import pytest

from app.models.credit import CreditLedger
from app.models.event import Event
from app.models.suggestion import Suggestion
from app.models.user import User
from app.services import suggestion_service
from app.services.suggestion_service import SuggestionError, get_writer
from tests.conftest import grant, signup

SUMMARY = "Did lots of stuff with sales teams and things for many years"


class FakeWriter:
    """Stands in for Claude: records calls and returns a fixed result."""

    def __init__(self, suggested="• Led a sales team of 12", changed=True, fail=False):
        self.suggested, self.changed, self.fail = suggested, changed, fail
        self.calls = []

    def write(self, field, text, context):
        self.calls.append((field, text, context))
        if self.fail:
            raise SuggestionError
        return self.suggested, self.changed


@pytest.fixture()
def writer(client):
    w = FakeWriter()
    client.app.dependency_overrides[get_writer] = lambda: w
    return w


def ask(client, headers, **body):
    return client.post("/api/suggestions", headers=headers, json={"field": "summary", "text": SUMMARY, **body})


def quota(client, headers):
    """The balance, with `remaining` = the free suggestion plus bought credits."""
    b = client.get("/api/billing/balance", headers=headers).json()
    return {**b, "remaining": b["free_suggestion_left"] + b["suggestion_credits"]}


def accept(client, headers, sid):
    return client.patch(f"/api/suggestions/{sid}", headers=headers, json={"status": "accepted"})


def event_list(client):
    with client.session_factory() as db:
        return [(e.event_type, e.event_metadata) for e in db.query(Event).order_by(Event.created_at)]


def test_requires_auth(client):
    assert client.get("/api/billing/balance").status_code == 401
    assert client.post("/api/suggestions", json={"field": "summary", "text": "x"}).status_code == 401


def test_a_new_user_has_one_free_suggestion_and_no_credits(client, auth):
    b = quota(client, auth[0])
    got = (b["free_suggestion_left"], b["suggestion_credits"], b["export_tokens"], b["alignment_tokens"])
    assert got == (1, 0, 0, 0)
    assert b["details_unlocked"] is False


def test_nothing_is_charged_until_the_suggestion_is_accepted(client, auth, writer):
    h = auth[0]
    r = ask(client, h, field="experience", entry_id="e1", context={"title": "Sales Lead", "company": "Acme"})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["original"] == SUMMARY and body["suggested"] == "• Led a sales team of 12"
    assert body["changed"] is True and body["status"] == "pending"
    # the fixed reply is one short bullet, so the writer is asked a second time (for 15 to 30 word bullets)
    first = writer.calls[0]
    assert first[:2] == ("experience", SUMMARY) and first[2]["title"] == "Sales Lead"
    assert "bullet 1 has" in first[2]["length_note"]  # the writer is told which bullet is short
    assert "15 to 30 words" in writer.calls[1][2]["retry_note"]
    assert quota(client, h)["free_suggestion_left"] == 1  # written, not accepted: still free
    assert accept(client, h, body["id"]).status_code == 200
    assert quota(client, h)["free_suggestion_left"] == 0


def test_after_the_free_one_is_accepted_a_new_suggestion_is_refused_before_any_ai_call(client, auth, writer):
    h = auth[0]
    assert accept(client, h, ask(client, h).json()["id"]).status_code == 200
    r = ask(client, h, text=SUMMARY + " and more")
    assert r.status_code == 402 and r.json()["error"]["code"] == "PAYMENT_REQUIRED"
    assert len(writer.calls) == 1  # the AI was not called for the refused request


def test_credits_are_used_one_per_accepted_suggestion(client, auth, writer):
    h = auth[0]
    grant(client, "suggestion", 20)
    for n in range(3):
        sid = ask(client, h, text=f"{SUMMARY} {n}").json()["id"]
        assert accept(client, h, sid).status_code == 200
    b = quota(client, h)
    assert (b["free_suggestion_left"], b["suggestion_credits"], b["details_unlocked"]) == (0, 18, True)
    with client.session_factory() as db:
        rows = db.query(Suggestion).order_by(Suggestion.created_at).all()
        assert [r.charged for r in rows] == ["free", "credit", "credit"]
        assert [e.delta for e in db.query(CreditLedger).order_by(CreditLedger.created_at)] == [20, -1, -1]


def test_accepting_twice_charges_once_and_a_declined_suggestion_is_free(client, auth, writer):
    h = auth[0]
    grant(client, "suggestion", 5)
    first = ask(client, h).json()["id"]
    assert accept(client, h, first).status_code == 200
    second = ask(client, h, text="Other text for another field of the CV").json()["id"]
    assert accept(client, h, second).status_code == 200 and accept(client, h, second).status_code == 200
    third = ask(client, h, text="Yet another text to improve").json()["id"]
    client.patch(f"/api/suggestions/{third}", headers=h, json={"status": "declined"})
    assert quota(client, h)["suggestion_credits"] == 4


def test_a_suggestion_written_while_credits_lasted_cannot_be_accepted_without_one(client, auth, writer):
    h = auth[0]
    a = ask(client, h).json()["id"]
    b = ask(client, h, text="Different text, written while the free one was still unused").json()["id"]
    assert accept(client, h, a).status_code == 200      # takes the free one
    r = accept(client, h, b)                              # nothing left to pay with
    assert r.status_code == 402 and r.json()["error"]["code"] == "PAYMENT_REQUIRED"
    assert client.get("/api/billing/balance", headers=h).json()["suggestion_credits"] == 0
    with client.session_factory() as db:
        assert db.get(Suggestion, uuid.UUID(b)).status == "pending"


def test_the_same_text_is_written_once_while_it_is_undecided(client, auth, writer):
    h = auth[0]
    first = ask(client, h).json()
    second = ask(client, h).json()
    assert first["id"] == second["id"] and len(writer.calls) == 1
    client.patch(f"/api/suggestions/{first['id']}", headers=h, json={"status": "declined"})
    assert ask(client, h).json()["id"] != first["id"] and len(writer.calls) == 2


def test_no_change_needed_is_not_counted(client, auth, writer):
    writer.suggested, writer.changed = SUMMARY, True  # "changed" but the same text: guarded
    r = ask(client, auth[0])
    assert r.json()["changed"] is False and r.json()["status"] == "unchanged"
    writer.changed = False
    r = ask(client, auth[0])
    assert r.json()["changed"] is False and r.json()["suggested"] == SUMMARY
    assert quota(client, auth[0])["remaining"] == 1


def test_failed_ai_call_is_not_counted(client, auth, writer):
    writer.fail = True
    r = ask(client, auth[0])
    assert r.status_code == 503 and r.json()["error"]["code"] == "SUGGESTION_FAILED"
    assert quota(client, auth[0])["remaining"] == 1
    with client.session_factory() as db:
        assert db.query(Suggestion).count() == 0


@pytest.mark.parametrize("body", [
    {"text": "   "},
    {"text": "x" * 5001},
    {"field": "education"},
    {"field": "summary", "text": ""},
    {"text": SUMMARY, "context": {"salary": "1"}},
])
def test_bad_requests_are_rejected_without_ai_call(client, auth, writer, body):
    r = ask(client, auth[0], **body)
    assert r.status_code == 422 and r.json()["error"]["code"] == "VALIDATION_ERROR"
    assert writer.calls == []
    assert SUMMARY not in r.text


def test_decisions_are_recorded_and_private(client, auth, writer):
    sid = ask(client, auth[0]).json()["id"]
    other = signup(client, "other@example.com").json()
    other_h = {"Authorization": f"Bearer {other['access_token']}"}
    assert client.patch(f"/api/suggestions/{sid}", headers=other_h, json={"status": "accepted"}).status_code == 404
    r = client.patch(f"/api/suggestions/{sid}", headers=auth[0], json={"status": "accepted"})
    assert r.status_code == 200 and r.json()["status"] == "accepted"
    assert client.patch(f"/api/suggestions/{sid}", headers=auth[0], json={"status": "pending"}).status_code == 422
    with client.session_factory() as db:
        assert db.query(Suggestion).one().decided_at is not None


def test_unchanged_suggestions_keep_their_status(client, auth, writer):
    writer.changed = False
    writer.suggested = SUMMARY  # the same text (letter case and spacing aside): no change
    sid = ask(client, auth[0]).json()["id"]
    r = client.patch(f"/api/suggestions/{sid}", headers=auth[0], json={"status": "declined"})
    assert r.json()["status"] == "unchanged"


def test_suggestions_are_linked_to_the_users_cv(client, auth, writer):
    client.patch("/api/cv", headers=auth[0], json={"content": {"summary": SUMMARY}})
    ask(client, auth[0])
    with client.session_factory() as db:
        assert db.query(Suggestion).one().cv_id is not None


def test_events_hold_no_cv_text(client, auth, writer):
    assert accept(client, auth[0], ask(client, auth[0]).json()["id"]).status_code == 200
    ask(client, auth[0], field="projects")
    events = event_list(client)
    assert events[2:] == [  # after signup and email_verified
        ("suggestion_requested", {"field": "summary", "changed": True, "source": "ai"}),
        ("payment_prompt_shown", {"item": "suggestion", "field": "projects"}),
    ]
    for text in (SUMMARY, "sales", "Led"):
        assert text not in repr(events)


def test_the_free_suggestion_comes_back_on_the_first_of_the_month_utc(client, auth):
    from app.services import credits_service
    with client.session_factory() as db:
        user = db.query(User).one()
        for ts in (datetime(2026, 9, 30, 23, 59, tzinfo=timezone.utc), datetime(2026, 10, 1, tzinfo=timezone.utc)):
            db.add(Suggestion(user_id=user.id, field="summary", original_text="a", suggested_text="b",
                              changed=True, status="accepted", charged="free", decided_at=ts))
        db.commit()
        september = credits_service.balance(db, user, now=datetime(2026, 9, 15, tzinfo=timezone.utc))
        october = credits_service.balance(db, user, now=datetime(2026, 10, 31, 23, 0, tzinfo=timezone.utc))
        december = credits_service.balance(db, user, now=datetime(2026, 12, 31, tzinfo=timezone.utc))
    assert september["free_suggestion_left"] == 0
    assert september["resets_at"] == datetime(2026, 10, 1, tzinfo=timezone.utc)
    assert october["free_suggestion_left"] == 0 and october["resets_at"] == datetime(2026, 11, 1, tzinfo=timezone.utc)
    assert december["free_suggestion_left"] == 1 and december["resets_at"] == datetime(2027, 1, 1, tzinfo=timezone.utc)


def test_house_style_prompt_matches_the_skill():
    root = Path(__file__).resolve().parents[2]
    skill = (root / ".claude" / "skills" / "cv-house-style" / "SKILL.md").read_text()
    body = skill.split("---", 2)[2].lstrip("\n") if skill.startswith("---") else skill
    assert suggestion_service.HOUSE_STYLE.strip() == body.strip(), (
        "backend/app/prompts/cv_house_style.md is out of date: copy the body of "
        ".claude/skills/cv-house-style/SKILL.md (without the front matter) into it."
    )


def test_claude_writer_maps_failures(monkeypatch):
    class Resp:
        def __init__(self, stop, parsed):
            self.stop_reason, self.parsed_output = stop, parsed

    class Client:
        def __init__(self, resp):
            self.beta = type("B", (), {"messages": type("M", (), {"parse": lambda _s, **kw: resp})()})()

    ok = suggestion_service.ClaudeSuggestionWriter(
        client=Client(Resp("end_turn", suggestion_service.Rewrite(suggested=" • Better ", changed=True))), model="m")
    assert ok.write("summary", "text", {}) == ("• Better", True)
    for resp in (Resp("refusal", None), Resp("max_tokens", None)):
        with pytest.raises(SuggestionError):
            suggestion_service.ClaudeSuggestionWriter(client=Client(resp), model="m").write("summary", "t", {})

    class CutOff:  # the SDK raises a ValidationError when the JSON is cut off at max_tokens
        beta = type("B", (), {"messages": type("M", (), {
            "parse": lambda _s, **kw: suggestion_service.Rewrite.model_validate_json('{"suggested": "• Bet')})()})()

    with pytest.raises(SuggestionError):
        suggestion_service.ClaudeSuggestionWriter(client=CutOff(), model="m").write("summary", "t", {})


# --- headline ----------------------------------------------------------------------

HEADLINE_CV = {
    "summary": "Product manager with 9 years in payments.",
    "experience": [
        {"id": "e1", "title": "Senior Product Manager", "company": "Acme Pay", "start": "2021-04", "current": "true"},
        {"id": "e2", "title": "Analyst", "company": "Old Co", "start": "2015", "end": "2017"},
    ],
}


def test_empty_headline_gets_a_suggestion_from_roles_and_summary(client, auth, writer):
    client.patch("/api/cv", headers=auth[0], json={"content": HEADLINE_CV})
    writer.suggested = "Senior Product Manager · Payments\n"
    r = ask(client, auth[0], field="headline", text="")
    assert r.status_code == 201, r.text
    assert r.json()["suggested"] == "Senior Product Manager · Payments" and r.json()["changed"] is True
    field, text, ctx = writer.calls[0]
    assert (field, text) == ("headline", "")
    assert "Role (current): Senior Product Manager, Acme Pay, 2021-04–present" in ctx["cv_facts"]
    assert "Role: Analyst, Old Co, 2015–2017" in ctx["cv_facts"]
    assert "Summary: Product manager with 9 years in payments." in ctx["cv_facts"]


def test_headline_needs_roles_or_summary_and_no_ai_call(client, auth, writer):
    r = ask(client, auth[0], field="headline", text="")
    assert r.status_code == 422 and "current role or a summary" in r.json()["error"]["message"]
    assert writer.calls == [] and quota(client, auth[0])["remaining"] == 1


# --- summary -----------------------------------------------------------------------

SUMMARY_CV = {
    **HEADLINE_CV,
    "experience": [
        {**HEADLINE_CV["experience"][0], "description": "• Launched UPI payments for 2M users"},
        HEADLINE_CV["experience"][1],
    ],
    "projects": [{"id": "p1", "name": "Fraud model", "description": "Cut chargebacks by 30%"}],
    "skills": ["Payments"],
}


def test_existing_summary_gets_facts_so_an_objective_can_be_replaced(client, auth, writer):
    # House-style rule 14: an objective is replaced by a statement from the CV's facts. The writer
    # gets the facts; the prompt and the checks keep a positioning statement from gaining claims.
    client.patch("/api/cv", headers=auth[0], json={"content": SUMMARY_CV})
    r = ask(client, auth[0], field="summary", text="Seeking a product leadership role in fintech")
    assert r.status_code == 201, r.text
    assert "Role (current): Senior Product Manager, Acme Pay" in writer.calls[0][2]["cv_facts"]
    assert "Summary:" not in writer.calls[0][2]["cv_facts"]  # the summary itself is not a fact


def test_empty_summary_is_written_from_roles_and_descriptions(client, auth, writer):
    client.patch("/api/cv", headers=auth[0], json={"content": SUMMARY_CV})
    writer.suggested = "Product manager with 9 years in payments."
    r = ask(client, auth[0], field="summary", text="  ")
    assert r.status_code == 201, r.text
    assert r.json()["changed"] is True and r.json()["original"] == ""
    facts = writer.calls[0][2]["cv_facts"]
    assert "Role (current): Senior Product Manager, Acme Pay, 2021-04–present" in facts
    assert "Work (Senior Product Manager, Acme Pay): • Launched UPI payments for 2M users" in facts
    assert "Project (Fraud model): Cut chargebacks by 30%" in facts
    assert "Skills: Payments" in facts
    assert "Summary:" not in facts
    assert quota(client, auth[0])["remaining"] == 1  # nothing is charged until it is accepted


def test_empty_summary_needs_experience_and_no_ai_call(client, auth, writer):
    r = ask(client, auth[0], field="summary", text="")
    assert r.status_code == 422 and "work experience first" in r.json()["error"]["message"]
    assert writer.calls == [] and quota(client, auth[0])["remaining"] == 1


def test_descriptions_are_cut_before_the_other_facts():
    cv = {**SUMMARY_CV, "experience": [{**SUMMARY_CV["experience"][0], "description": "x" * 20000}]}
    facts = suggestion_service.cv_facts(cv, include_descriptions=True)
    assert len(facts) == suggestion_service.MAX_FACTS_WITH_DESCRIPTIONS_CHARS
    assert "Skills: Payments" in facts


def test_claude_writer_without_api_key_fails_cleanly(monkeypatch):
    import anthropic

    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_AUTH_TOKEN", raising=False)
    keyless = anthropic.Anthropic(api_key=None)
    with pytest.raises(SuggestionError):
        suggestion_service.ClaudeSuggestionWriter(client=keyless, model="m").write("summary", "t", {})


def test_a_rewrite_is_a_suggestion_even_if_the_writer_says_unchanged(client, auth, writer):
    # Before: the writer's flag decided, so this rewrite was dropped and the user saw nothing.
    writer.changed = False
    writer.suggested = "• Led a sales team of 12"
    r = ask(client, auth[0])
    assert r.status_code == 201, r.text
    assert r.json()["changed"] is True and r.json()["status"] == "pending"
    assert r.json()["suggested"] == "• Led a sales team of 12"


def test_case_and_spacing_alone_are_not_a_change(client, auth, writer):
    writer.suggested = "  " + SUMMARY.upper() + "  "
    r = ask(client, auth[0])
    assert r.json()["changed"] is False and r.json()["status"] == "unchanged"
    assert quota(client, auth[0])["remaining"] == 1  # not counted against the quota


# --- a suggestion never loses details ----------------------------------------------------------

LONG = (
    "Led multiple strategic client programs across automotive, infrastructure and global banking.\n"
    "• Delivered Nissan's enterprise-scale dealer portal on Adobe Experience Manager (AEM) with Adobe Analytics and "
    "Multi-Site Management for ~150 dealer locations, leveraging responsive design.\n"
    "• Managed multiple digital transformation programs for Network Rail (UK) on the Digital Delivery Platform.\n"
    "• Established the SharePoint Office 365 factory delivery model for AkzoNobel, migrating 5,000+ site collections "
    "and 20,000+ sites, including Nintex workflows and InfoPath forms.\n"
    "• Directed delivery of the Meritsoft claims platform for Barclays, HSBC, JP Morgan and UBS."
)
FIRST_LINE = LONG.splitlines()[0]


class DroppingThenCompleteWriter(FakeWriter):
    """First answer keeps only the first line (what the user saw); the second, asked for the complete text, is full."""

    def write(self, field, text, context):
        self.calls.append((field, text, context))
        if context.get("retry_note"):
            return text.replace("Led multiple", "Led several", 1), True
        return FIRST_LINE, True


def test_a_rewrite_that_drops_bullets_is_asked_again_for_the_complete_text(client, auth):
    w = DroppingThenCompleteWriter()
    client.app.dependency_overrides[get_writer] = lambda: w
    r = ask(client, auth[0], field="experience", text=LONG)
    assert r.status_code == 201, r.text
    body = r.json()
    assert len(w.calls) == 2 and "COMPLETE text" in w.calls[1][2]["retry_note"]
    assert body["changed"] is True and "Nissan" in body["suggested"] and "5,000+" in body["suggested"]


def test_a_rewrite_that_keeps_dropping_details_is_never_offered(client, auth):
    w = FakeWriter(suggested=FIRST_LINE, changed=True)  # always the first line only
    client.app.dependency_overrides[get_writer] = lambda: w
    r = ask(client, auth[0], field="experience", text=LONG)
    assert r.status_code == 201
    body = r.json()
    assert body["changed"] is False and body["status"] == "unchanged" and body["suggested"] == LONG
    assert len(w.calls) == 2
    assert quota(client, auth[0])["free_suggestion_left"] == 1  # nothing was charged


def test_the_guard_allows_real_rewording_and_catches_real_losses():
    from app.services.suggestion_guard import drops_details
    reworded = LONG.replace("Led multiple", "Led several")
    reworded = reworded.replace("leveraging responsive design", "using responsive design")
    reworded = reworded.replace("5,000+", "5000+")  # a figure written another way is still the same figure
    assert not drops_details(LONG, reworded, "experience")
    assert drops_details(LONG, FIRST_LINE, "experience")
    lost = LONG.replace("5,000+", "many").replace("20,000+", "many")
    assert drops_details(LONG, lost, "experience")  # half the figures are gone
    summary = "Highly motivated analyst with 5 years in retail data at Acme."
    assert not drops_details(summary, "Analyst with 5 years in retail data at Acme.", "summary")


# --- guard: names not in the CV --------------------------------------------------------

def test_a_name_missing_from_the_cv_is_flagged_but_not_rejected(client, auth, writer):
    client.patch("/api/cv", headers=auth[0], json={"content": HEADLINE_CV})
    writer.suggested = "Led integration at Contoso Ltd across 3 regions"
    r = ask(client, auth[0], field="experience", entry_id="e1", text="Led integration across 3 regions",
            context={"title": "Senior Product Manager", "company": "Acme Pay"})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["status"] == "pending" and body["changed"] is True  # not rejected
    assert body["missing_details"] == ["Contoso", "Ltd"]


def test_names_in_the_cv_are_not_flagged(client, auth, writer):
    client.patch("/api/cv", headers=auth[0], json={"content": HEADLINE_CV})
    writer.suggested = "Led integration at Acme Pay across 3 regions"
    r = ask(client, auth[0], field="experience", entry_id="e1", text="Led integration across 3 regions")
    assert r.json()["missing_details"] == []


def test_stored_suggestions_do_not_carry_missing_details(client, auth, writer):
    client.patch("/api/cv", headers=auth[0], json={"content": HEADLINE_CV})
    writer.suggested = "Led integration at Contoso Ltd"
    sid = ask(client, auth[0], field="experience", entry_id="e1", text="Led integration").json()["id"]
    r = client.patch(f"/api/suggestions/{sid}", headers=auth[0], json={"status": "declined"})
    assert r.json()["missing_details"] == []


def test_a_suggestion_written_before_the_server_started_is_not_reused(client, auth, writer, monkeypatch):
    from datetime import datetime, timedelta, timezone
    from app.services import suggestion_service
    h = auth[0]
    assert ask(client, h, field="experience", entry_id="e1").status_code == 201
    first = len(writer.calls)
    ask(client, h, field="experience", entry_id="e1")
    assert len(writer.calls) == first  # same server run: reused
    monkeypatch.setattr(suggestion_service, "_STARTED", datetime.now(timezone.utc) + timedelta(minutes=1))
    ask(client, h, field="experience", entry_id="e1")
    assert len(writer.calls) > first  # a newer server: written again


def test_the_writer_asks_for_a_set_thinking_effort(monkeypatch):
    """Thinking was most of the time of a suggestion (about 30 s of 35), so the effort is set, and can be changed."""
    from app.config import get_settings
    seen = []

    class Resp:
        stop_reason, parsed_output = "end_turn", suggestion_service.Rewrite(suggested="x", changed=True)

    class Client:
        beta = type("B", (), {"messages": type("M", (), {"parse": lambda _s, **kw: seen.append(kw) or Resp()})()})()

    suggestion_service.ClaudeSuggestionWriter(client=Client(), model="m").write("summary", "t", {})
    assert seen[-1]["output_config"] == {"effort": "medium"}
    monkeypatch.setenv("SUGGESTION_EFFORT", "")
    get_settings.cache_clear()
    try:
        suggestion_service.ClaudeSuggestionWriter(client=Client(), model="m").write("summary", "t", {})
        assert "output_config" not in seen[-1]  # empty: the model's own default
    finally:
        monkeypatch.undo()
        get_settings.cache_clear()


# --- one listed bullet (`fix`): offered only if it fixes what it was listed for -------------------------------------

BULLET = "Report to the Director and the global head of Research IT, owning all milestones in the coverage hours"
FIXED = "Led the Research IT team, owning all milestones in the coverage hours and reporting to the Director and head"


def ask_bullet(client, headers, **body):
    return client.post("/api/suggestions", headers=headers,
                       json={"field": "experience", "entry_id": "e1", "text": BULLET, "fix": ["verb"], **body})


def save_cv_with_current_job(client, headers):
    from tests.test_ats import cv_content
    content = cv_content()
    content["experience"][0]["id"] = "e1"
    content["experience"][0]["description"] = "• " + BULLET
    assert client.patch("/api/cv", headers=headers, json={"content": content}).status_code == 200


def test_a_bullet_rewrite_that_does_not_fix_the_reason_is_not_offered(client, auth, writer):
    """'Report' became 'Reported': still not a listed action verb, so nothing is offered and nothing can be charged."""
    save_cv_with_current_job(client, auth[0])
    writer.suggested = BULLET.replace("Report ", "Reported ", 1)
    r = ask_bullet(client, auth[0])
    assert r.status_code == 201 and r.json()["changed"] is False
    assert len(writer.calls) == 2                                           # one more try, with the problem named
    assert "did not fix this" in writer.calls[1][2]["retry_note"]


def test_a_bullet_rewrite_that_fixes_the_reason_is_offered_and_the_writer_is_told_what_to_fix(client, auth, writer):
    save_cv_with_current_job(client, auth[0])
    writer.suggested = FIXED
    r = ask_bullet(client, auth[0])
    assert r.status_code == 201 and r.json()["changed"] is True and r.json()["suggested"] == FIXED
    note = writer.calls[0][2]["fix_note"]
    assert "listed action verbs" in note and "present tense" in note        # the current job: present tense


def test_the_fix_reasons_are_only_for_job_and_project_bullets(client, auth, writer):
    r = ask(client, auth[0], fix=["verb"])
    assert r.status_code == 201
    assert "fix_note" not in writer.calls[0][2]
