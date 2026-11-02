from types import SimpleNamespace

from app.services.cv_parser import ClaudeCvParser, ParsedResume
from app.services.suggestion_service import ClaudeSuggestionWriter, Rewrite, get_writer
from app.services.token_usage import TokenCounter, metadata_of
from app.models.event import Event
from tests.test_parsing import collect, fake_client
from tests.test_suggestions import SUMMARY, ask

USAGE = SimpleNamespace(input_tokens=100, output_tokens=40, cache_read_input_tokens=300, cache_creation_input_tokens=5)


def test_counter_adds_calls_and_ignores_missing_usage():
    c = TokenCounter()
    c.add(USAGE)
    c.add(USAGE)
    c.add(None)
    assert c.metadata() == {"input_tokens": 200, "output_tokens": 80, "cache_read_tokens": 600,
                            "cache_write_tokens": 10, "ai_calls": 3}


def test_metadata_of_object_without_counter_is_empty():
    assert metadata_of(object()) == {}


def test_parser_adds_up_its_three_calls():
    output = ParsedResume.model_validate({"basics": {"name": "Jane Doe"}})
    client, _ = fake_client(SimpleNamespace(stop_reason="end_turn", parsed_output=output, _request_id="r", usage=USAGE))
    parser = ClaudeCvParser(client=client, model="m")
    collect(parser.parse_text("Jane Doe CV"))
    meta = parser.tokens.metadata()
    assert meta["ai_calls"] == 3 and meta["input_tokens"] == 300 and meta["output_tokens"] == 120


def test_suggestion_event_carries_token_counts(client, auth):
    class Writer(ClaudeSuggestionWriter):
        def __init__(self):
            msgs = SimpleNamespace(parse=lambda **kw: SimpleNamespace(
                stop_reason="end_turn", usage=USAGE, parsed_output=Rewrite(suggested="• Led a team", changed=True)))
            super().__init__(client=SimpleNamespace(beta=SimpleNamespace(messages=msgs)), model="m")

    client.app.dependency_overrides[get_writer] = Writer
    assert ask(client, auth[0]).status_code == 201
    with client.session_factory() as db:
        meta = [e.event_metadata for e in db.query(Event).filter_by(event_type="suggestion_requested")][0]
    assert meta["input_tokens"] == 100 and meta["output_tokens"] == 40 and meta["ai_calls"] == 1
    assert meta["field"] == "summary" and SUMMARY not in str(meta)
