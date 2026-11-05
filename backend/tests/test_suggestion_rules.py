import pytest

from app.config import get_settings
from app.models.event import Event
from app.services import suggestion_rules as rules
from app.services.ats import text as tx
from app.services.ats.lists import ACTION_VERBS
from app.services.suggestion_service import get_writer
from tests.test_suggestions import FakeWriter, ask

TAIL = "the quarterly reporting process for the regional finance team across three business units over two years"


def test_every_listed_verb_has_a_base_form_and_recognised_forms():
    assert set(ACTION_VERBS) == set(rules._BASE)
    for past, base in rules._BASE.items():
        assert tx.is_strong_verb(rules._gerund(base)), past
        assert rules._FORMS[rules._gerund(base)][0] == past or past in ("cut", "forecast")


@pytest.mark.parametrize("text,current,expected", [
    (f"Responsible for managing {TAIL}", False, f"Managed {TAIL}"),
    (f"• I was responsible for leading {TAIL}", False, f"• Led {TAIL}"),
    (f"Responsible for managing {TAIL}", True, f"Manage {TAIL}"),
    (f"I led {TAIL}", None, f"Led {TAIL}"),
    (f"Manage {TAIL}", False, f"Managed {TAIL}"),
    (f"Managing {TAIL}", True, f"Manage {TAIL}"),
    (f"Managed {TAIL}", True, f"Managed {TAIL}"),  # a past-tense bullet in a current role is left
])
def test_mechanical_fixes(text, current, expected):
    assert rules.apply("experience", text, current).text == expected


def test_already_compliant_text_is_unchanged_without_ai():
    out = rules.apply("experience", f"• Managed {TAIL}\n• Led {TAIL}", False)
    assert out is not None and not out.changed


@pytest.mark.parametrize("field,text,current", [
    ("summary", f"Managed {TAIL}", False),               # only descriptions
    ("experience", f"Helped {TAIL}", False),             # weak opener: the AI (or the user) decides
    ("experience", "Managed a team", False),             # too short
    ("experience", f"Responsible for handling {TAIL}", False),   # verb not on the list
    ("experience", f"Responsible for managing {TAIL}", None),    # role unknown: no guessing
    ("experience", f"Managed {TAIL}\nHelped {TAIL}", False),     # one bullet fails: all go to the AI
    ("experience", "", False),
])
def test_everything_else_goes_to_the_ai(field, text, current):
    assert rules.apply(field, text, current) is None


@pytest.fixture()
def rules_first(monkeypatch):
    monkeypatch.setenv("SUGGESTION_RULES_FIRST", "true")
    get_settings.cache_clear()
    yield
    monkeypatch.delenv("SUGGESTION_RULES_FIRST")
    get_settings.cache_clear()


def events(client):
    with client.session_factory() as db:
        return [e.event_metadata for e in db.query(Event).filter_by(event_type="suggestion_requested")]


def test_rule_fix_needs_to_know_the_role(client, auth, rules_first):
    w = FakeWriter()
    client.app.dependency_overrides[get_writer] = lambda: w
    r = ask(client, auth[0], field="experience", text=f"Responsible for managing {TAIL}")
    # no saved CV, so the role is unknown: the AI writes it
    assert r.status_code == 201 and len(w.calls) >= 1 and events(client)[-1]["source"] == "ai"


def test_a_rule_result_is_paid_for_on_accept_like_any_suggestion(client, auth, rules_first):
    w = FakeWriter()
    client.app.dependency_overrides[get_writer] = lambda: w
    from app.services import suggestion_service as ss
    with client.session_factory() as db:
        user = db.query(ss.User).one()
        content = {"experience": [{"id": "e1", "current": "false"}]}
        row = ss.suggest(db, user, w, "experience", "e1", f"Responsible for managing {TAIL}", {}, None, content)
    assert w.calls == [] and row.changed and row.suggested_text == f"Managed {TAIL}" and row.source == "rules"
    assert row.status == "pending"  # nothing is charged until the user accepts it
    from tests.test_suggestions import accept
    assert accept(client, auth[0], str(row.id)).status_code == 200
    assert client.get("/api/billing/balance", headers=auth[0]).json()["free_suggestion_left"] == 0
