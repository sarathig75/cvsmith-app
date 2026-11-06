from app.models.event import Event


def send(client, headers, **body):
    return client.post("/api/events", headers=headers, json=body)


def test_requires_auth(client):
    assert client.post("/api/events", json={"event": "detail_fixed"}).status_code == 401


def test_records_a_guide_event_with_option_and_source_only(client, auth):
    r = send(client, auth[0], event="guide_correction_applied", option="jobs", source="ai")
    assert r.status_code == 204
    with client.session_factory() as db:
        row = db.query(Event).filter_by(event_type="guide_correction_applied").one()
        assert row.event_metadata == {"option": "jobs", "source": "ai"}


def test_other_events_and_free_text_are_refused(client, auth):
    h = auth[0]
    assert send(client, h, event="signup").status_code == 422
    assert send(client, h, event="detail_fixed", option="My phone is 98765").status_code == 422
    assert send(client, h, event="detail_fixed", text="anything").status_code == 422
    with client.session_factory() as db:
        assert db.query(Event).filter_by(event_type="detail_fixed").count() == 0
