"""Writing a job description from the user's answers (guided canvas, stage 5)."""
from app.models.suggestion import Suggestion
from tests.test_suggestions import FakeWriter, accept, event_list, quota
from app.services.suggestion_service import get_writer

GOOD = (
    "• Led a team of 12 sales executives across three regions, setting weekly targets and coaching every member\n"
    "• Built a pipeline report in Excel that showed deal stages, so managers could plan the month with confidence\n"
    "• Trained new joiners on the product range and the sales process, cutting their time to first sale in half"
)


def answers(client, headers, **body):
    payload = {"field": "experience", "entry_id": "e1", "did": "Led a team of 12 sales executives",
               "tools": "Excel", "numbers": "12 people", "context": {"title": "Sales Lead", "company": "Acme"}}
    return client.post("/api/suggestions/from-answers", headers=headers, json={**payload, **body})


def use(client, text):
    w = FakeWriter(suggested=text)
    client.app.dependency_overrides[get_writer] = lambda: w
    return w


def test_writes_from_the_answers_and_charges_only_on_accept(client, auth):
    h = auth[0]
    w = use(client, GOOD)
    r = answers(client, h)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["original"] == "" and body["suggested"] == GOOD and body["status"] == "pending"
    field, text, ctx = w.calls[0]
    assert field == "experience" and ctx["from_answers"] and "What I did: Led a team of 12" in text
    assert "Tools and methods: Excel" in text and "Numbers (results, team size): 12 people" in text
    assert quota(client, h)["free_suggestion_left"] == 1
    assert accept(client, h, body["id"]).status_code == 200
    assert quota(client, h)["free_suggestion_left"] == 0
    assert ("suggestion_requested", {"field": "experience", "changed": True, "source": "answers"}) in [
        (t, {k: v for k, v in m.items() if k in ("field", "changed", "source")}) for t, m in event_list(client)]


def test_names_and_numbers_the_answers_lack_are_alerted_not_refused(client, auth):
    h = auth[0]
    use(client, GOOD.replace("Excel", "Tableau").replace("12 sales", "40 sales"))
    r = answers(client, h)
    assert r.status_code == 201
    assert r.json()["missing_details"] == ["Tableau", "40"]
    assert r.json()["status"] == "pending"  # still can be applied


def test_nothing_to_alert_when_the_answers_support_the_text(client, auth):
    use(client, GOOD)
    assert answers(client, auth[0]).json()["missing_details"] == []


def test_an_empty_what_i_did_is_refused_before_any_ai_call(client, auth):
    w = use(client, GOOD)
    r = answers(client, auth[0], did="   ")
    assert r.status_code == 422 and w.calls == []


def test_only_jobs_and_projects(client, auth):
    assert answers(client, auth[0], field="summary").status_code == 422


def test_no_credit_is_refused_before_any_ai_call(client, auth):
    h = auth[0]
    w = use(client, GOOD)
    assert accept(client, h, answers(client, h).json()["id"]).status_code == 200
    n = len(w.calls)
    r = answers(client, h, did="Ran the north region")
    assert r.status_code == 402 and len(w.calls) == n


def test_a_text_that_misses_the_checks_is_asked_for_again_once(client, auth):
    w = use(client, "• Led a team")
    r = answers(client, auth[0])
    assert r.status_code == 201 and len(w.calls) == 2
    assert "15 to 30 words" in w.calls[1][2]["retry_note"]


def test_failure_stores_nothing(client, auth):
    client.app.dependency_overrides[get_writer] = lambda: FakeWriter(fail=True)
    assert answers(client, auth[0]).status_code == 503
    with client.session_factory() as db:
        assert db.query(Suggestion).count() == 0
