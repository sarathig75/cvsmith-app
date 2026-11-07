"""The spelling check: likely typos with the right spelling, validated on the server; free; nothing is changed."""
from app.models.event import Event
from app.services.spelling_service import ClaudeSpellChecker, Found, Issue, get_spell_checker, validated


class FakeChecker:
    def __init__(self, issues=None, fail=False):
        self.issues, self.fail, self.calls = issues or [], fail, []

    def check(self, items):
        self.calls.append(items)
        if self.fail:
            from app.utils import errors
            raise errors.spelling_unavailable()
        return validated(items, [Issue(**i) for i in self.issues])


def use(client, checker):
    client.app.dependency_overrides[get_spell_checker] = lambda: checker
    return checker


def ask(client, headers, items):
    return client.post("/api/spelling/check", headers=headers, json={"items": items})


def test_requires_auth(client):
    assert client.post("/api/spelling/check", json={"items": [{"id": "a", "text": "x"}]}).status_code == 401


def test_finds_a_typo_and_changes_nothing(client, auth):
    c = use(client, FakeChecker([{"id": "skill:0", "wrong": "Managment", "right": "Management"}]))
    r = ask(client, auth[0], [{"id": "skill:0", "text": "Project Managment"}, {"id": "skill:1", "text": "Scrum"}])
    assert r.status_code == 200
    assert r.json() == {"issues": [{"id": "skill:0", "wrong": "Managment", "right": "Management"}]}
    assert len(c.calls) == 1 and [i["id"] for i in c.calls[0]] == ["skill:0", "skill:1"]


def test_only_plausible_corrections_are_kept():
    items = [{"id": "a", "text": "Led a team at Infosys using Jira and PEGA, 15 years in Pune"}]
    bad = [
        Issue(id="a", wrong="Infosys", right="Infosis"),       # a small correction of a word in the text: kept
        Issue(id="a", wrong="Jira", right="Jira"),             # nothing to change
        Issue(id="a", wrong="PEGA", right="Pega"),             # an acronym is never a typo
        Issue(id="a", wrong="15", right="16"),                 # numbers are never typos
        Issue(id="a", wrong="Puna", right="Pune"),             # not in the text
        Issue(id="a", wrong="team", right="completely different"),  # not a correction
        Issue(id="zzz", wrong="team", right="teem"),           # not an item that was sent
    ]
    kept = validated(items, bad)
    assert [(k["wrong"], k["right"]) for k in kept] == [("Infosys", "Infosis")]


def test_at_most_five_issues_per_item_and_no_repeats():
    text = "aaaa bbbb cccc dddd eeee ffff gggg"
    issues = [Issue(id="a", wrong=w, right=w + "s") for w in text.split()]
    issues.append(Issue(id="a", wrong="aaaa", right="aaaas"))
    assert len(validated([{"id": "a", "text": text}], issues)) == 5


def test_a_whole_word_must_match():
    assert validated([{"id": "a", "text": "Management skills"}], [Issue(id="a", wrong="Manage", right="Manager")]) == []


def test_the_check_is_free_and_recorded_without_text(client, auth):
    use(client, FakeChecker([{"id": "t", "wrong": "Managment", "right": "Management"}]))
    assert ask(client, auth[0], [{"id": "t", "text": "Project Managment"}]).status_code == 200
    with client.session_factory() as db:
        e = db.query(Event).filter_by(event_type="spelling_checked").one()
        assert e.event_metadata["items"] == 1 and e.event_metadata["found"] == 1
        assert "Managment" not in str(e.event_metadata)
    b = client.get("/api/billing/balance", headers=auth[0]).json()
    assert (b["free_suggestion_left"], b["suggestion_credits"]) == (1, 0)    # nothing was used


def test_bad_bodies_and_failures(client, auth):
    h = auth[0]
    assert ask(client, h, []).status_code == 422
    assert ask(client, h, [{"id": "a", "text": "x" * 4001}]).status_code == 422
    assert ask(client, h, [{"id": str(i), "text": "x"} for i in range(41)]).status_code == 422
    c = use(client, FakeChecker())
    assert ask(client, h, [{"id": "a", "text": "   "}]).json() == {"issues": []} and c.calls == []   # blank: no call
    use(client, FakeChecker(fail=True))
    r = ask(client, h, [{"id": "a", "text": "Project"}])
    assert r.status_code == 503 and r.json()["error"]["code"] == "SPELLING_UNAVAILABLE"


def test_the_claude_checker_sends_the_texts_as_data_and_validates_the_answer():
    class Msgs:
        def __init__(self):
            self.sent = None

        def parse(self, **kw):
            self.sent = kw

            class R:
                stop_reason = "end_turn"
                usage = None
                parsed_output = Found(issues=[Issue(id="a", wrong="Managment", right="Management"),
                                              Issue(id="a", wrong="Nonexistent", right="Existent")])
            return R()

    class Beta:
        messages = Msgs()

    class Client:
        beta = Beta()
        api_key = "k"

    checker = ClaudeSpellChecker(client=Client())
    out = checker.check([{"id": "a", "text": "Project Managment"}])
    assert out == [{"id": "a", "wrong": "Managment", "right": "Management"}]   # the word not in the text is dropped
    sent = Beta.messages.sent
    assert '<item id="a">' in sent["messages"][0]["content"] and "Project Managment" in sent["messages"][0]["content"]
    assert "never rewrite" in sent["system"][0]["text"].lower() or "Never rewrite" in sent["system"][0]["text"]
