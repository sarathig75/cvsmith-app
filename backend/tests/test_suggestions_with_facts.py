"""Adding the user's own numbers to named bullets (guided canvas: "the details only you know")."""
from app.services.suggestion_service import get_writer
from tests.test_suggestions import FakeWriter, accept, event_list, quota

TEXT = (
    "• Led the replatforming programme for a retail client across four markets, working with delivery teams daily\n"
    "• Reduced the time needed to onboard new stores by redesigning the checklist, training and the handover steps\n"
    "• Reported progress to the steering group every month and kept the risks, the budget and the plan up to date"
)
WITH_FACTS = TEXT.replace("delivery teams daily", "14 engineers and 3 vendors daily").replace(
    "handover steps", "handover steps, from 10 days to 4")


def use(client, text):
    w = FakeWriter(suggested=text)
    client.app.dependency_overrides[get_writer] = lambda: w
    return w


def ask(client, headers, **body):
    payload = {"field": "experience", "entry_id": "e1", "text": TEXT,
               "facts": [{"bullet": 1, "text": "14 engineers, 3 vendors"}, {"bullet": 2, "text": "from 10 days to 4"}],
               "context": {"title": "Delivery Manager", "company": "Northwind"}}
    return client.post("/api/suggestions/add-facts", headers=headers, json={**payload, **body})


def test_adds_the_users_numbers_and_charges_only_on_accept(client, auth):
    h = auth[0]
    w = use(client, WITH_FACTS)
    r = ask(client, h)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["original"] == TEXT and body["suggested"] == WITH_FACTS and body["status"] == "pending"
    assert body["missing_details"] == []
    field, text, ctx = w.calls[0]
    assert text == TEXT and "Bullet 1: 14 engineers, 3 vendors" in ctx["added_facts"]
    assert "Bullet 2: from 10 days to 4" in ctx["added_facts"]
    assert quota(client, h)["free_suggestion_left"] == 1                      # written, not accepted: still free
    assert accept(client, h, body["id"]).status_code == 200
    assert quota(client, h)["free_suggestion_left"] == 0
    assert ("suggestion_requested", "facts") in [(t, m.get("source")) for t, m in event_list(client)]


def test_a_number_the_user_did_not_give_is_alerted_not_refused(client, auth):
    use(client, WITH_FACTS.replace("every month", "every month for 99 weeks"))
    r = ask(client, auth[0])
    assert r.status_code == 201 and r.json()["status"] == "pending"
    assert r.json()["missing_details"] == ["99"]


def test_facts_without_a_number_are_skipped_and_none_left_is_refused(client, auth):
    w = use(client, WITH_FACTS)
    facts = [{"bullet": 1, "text": "improved a lot"}, {"bullet": 2, "text": "from 10 days to 4"}]
    r = ask(client, auth[0], facts=facts)
    assert r.status_code == 201 and "improved a lot" not in w.calls[0][2]["added_facts"]
    n = len(w.calls)
    r = ask(client, auth[0], facts=[{"bullet": 1, "text": "a lot"}, {"bullet": 2, "text": ""}])
    assert r.status_code == 422 and len(w.calls) == n
    assert ask(client, auth[0], facts=[{"bullet": 7, "text": "5 people"}]).status_code == 422   # no such bullet
    assert ask(client, auth[0], field="summary").status_code == 422


def test_no_credit_is_refused_before_any_ai_call(client, auth):
    h = auth[0]
    w = use(client, WITH_FACTS)
    assert accept(client, h, ask(client, h).json()["id"]).status_code == 200
    n = len(w.calls)
    r = ask(client, h, facts=[{"bullet": 3, "text": "12 risks"}])
    assert r.status_code == 402 and len(w.calls) == n


def test_a_fact_the_writer_left_out_is_asked_for_once_more(client, auth):
    w = use(client, TEXT.replace("delivery teams daily", "14 engineers and 3 vendors daily"))   # only bullet 1's fact
    r = ask(client, auth[0])
    assert r.status_code == 201 and len(w.calls) >= 2
    assert "bullet 2: from 10 days to 4" in w.calls[-1][2]["retry_note"]


def test_a_text_that_does_not_change_is_unchanged_and_free(client, auth):
    use(client, TEXT)
    r = ask(client, auth[0])
    assert r.status_code == 201 and r.json()["status"] == "unchanged" and r.json()["changed"] is False
