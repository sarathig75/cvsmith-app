"""The one stored CV: conversions between the stored resume, the Canvas draft, a parser fragment and the export."""
import copy
import json

from app.services import resume as rs

DRAFT = {
    "personal": {"name": "Anita Rao", "headline": "Delivery Manager", "email": "anita@example.com",
                 "phone": "+91 98765 43210", "location": "Pune, India", "linkedin": "https://linkedin.com/in/anita",
                 "portfolio": "https://anita.example.com"},
    "summary": "Delivery manager with eight years in retail technology programmes.",
    "experience": [
        {"id": "e1", "title": "Delivery Manager", "company": "Northwind", "start": "2021-03", "end": "",
         "current": "true", "yearOnly": "",
         "description": "Leads four squads.\n• Led the programme\n• Cut costs by 20%"},
        {"id": "e2", "title": "Analyst", "company": "Beta", "start": "2016", "end": "2019", "current": "",
         "yearOnly": "true", "description": "- Dash bullet\n\n• Second after a blank line\nA plain line after bullets"},
    ],
    "projects": [{"id": "p1", "name": "Portal", "url": "https://x.example", "start": "2020-01", "end": "2020-06",
                  "yearOnly": "", "description": "Order tracking.\n• Built it"}],
    "education": [{"id": "d1", "degree": "BSc Computer Science", "school": "Pune University", "start": "2008",
                   "end": "2012", "score": "CGPA 8.2", "yearOnly": "true"}],
    "skills": ["Excel", "SQL", "Stakeholder management"],
    "certifications": [{"id": "c1", "name": "PMP", "issuer": "PMI", "date": "2019-05", "yearOnly": ""}],
    "others": [
        {"id": "o1", "kind": "interest", "section": "", "title": "Chess", "detail": "openings, endgames", "start": "",
         "end": "", "description": "", "yearOnly": ""},
        {"id": "o2", "kind": "language", "section": "", "title": "English", "detail": "Fluent", "start": "", "end": "",
         "description": "", "yearOnly": ""},
        {"id": "o3", "kind": "custom", "section": "", "title": "", "detail": "", "start": "", "end": "",
         "description": "A heading-less note", "yearOnly": ""},
        {"id": "o4", "kind": "award", "section": "", "title": "Best Lead", "detail": "Northwind", "start": "2022",
         "end": "", "description": "For the replatforming", "yearOnly": "true"},
        {"id": "o5", "kind": "volunteer", "section": "", "title": "Mentor", "detail": "NGO", "start": "2018-01",
         "end": "2019-01", "description": "Mentored students.\n• Ran 10 sessions", "yearOnly": ""},
    ],
}


def test_the_draft_comes_back_exactly_after_being_stored():
    stored = rs.from_canvas(DRAFT)
    assert rs.to_canvas(stored) == DRAFT                       # text, bullets, flags, ids and the order of "Others"
    assert rs.to_canvas(json.loads(json.dumps(stored))) == DRAFT   # and after a trip through the database's JSON
    assert rs.from_canvas(rs.to_canvas(stored), stored) == stored  # storing it again changes nothing


def test_the_stored_resume_is_json_resume_with_extras_under_one_key():
    stored = rs.from_canvas(DRAFT)
    assert stored["basics"]["label"] == "Delivery Manager"
    assert stored["basics"]["location"] == {"address": "Pune, India"}
    job = stored["work"][0]
    assert job["position"] == "Delivery Manager" and job["name"] == "Northwind" and "endDate" not in job
    assert job["summary"] == "Leads four squads." and job["highlights"] == ["Led the programme", "Cut costs by 20%"]
    assert job[rs.X] == {"id": "e1", "current": "true"}        # no "description" extra: the split loses nothing
    # as typed, kept when a split would change it
    assert stored["work"][1][rs.X]["description"].startswith("- Dash bullet")
    assert stored["skills"] == [{"name": "Excel"}, {"name": "SQL"}, {"name": "Stakeholder management"}]
    assert stored[rs.X]["version"] == rs.VERSION and stored[rs.X]["othersOrder"] == ["o1", "o2", "o3", "o4", "o5"]
    assert stored["languages"][0]["language"] == "English"
    assert stored["interests"][0]["keywords"] == ["openings", "endgames"]


def test_unknown_draft_keys_are_kept():
    draft = copy.deepcopy(DRAFT)
    draft["experience"][0]["rating"] = "5"
    draft["newSection"] = {"a": 1}
    again = rs.to_canvas(rs.from_canvas(draft))
    assert again["experience"][0]["rating"] == "5" and again["newSection"] == {"a": 1}


def test_an_empty_draft_and_no_resume():
    assert rs.to_canvas(None) is None and rs.to_canvas({}) is None
    empty = rs.to_canvas(rs.from_canvas(rs.empty_canvas()))
    assert empty == rs.empty_canvas()


FRAGMENT = {
    "basics": {"name": "Anita Rao", "label": "Manager", "email": "a@x.co", "phone": "123", "url": "https://p.example",
               "summary": "Eight years in retail.",
               "location": {"city": "Pune", "region": "MH", "countryCode": "IN"},
               "profiles": [{"network": "LinkedIn", "url": "https://linkedin.com/in/a"}]},
    "work": [{"name": "Northwind", "position": "Manager", "startDate": "2021-3", "endDate": "", "current": True,
              "summary": "Leads squads.", "highlights": ["Led it", "Cut costs"]},
             {"name": "Beta", "position": "Analyst", "startDate": "2016", "endDate": "2019-13"}],
    "education": [{"institution": "Pune University", "studyType": "BSc", "area": "Computer Science",
                   "startDate": "2008", "endDate": "2012"}],
    "skills": [{"name": "Core", "keywords": ["Excel", "SQL", "excel"]}, {"name": "Leadership"}],
    "certificates": [{"name": "PMP", "issuer": "PMI", "date": "2019-05-17"}],
    "projects": [{"name": "Portal", "description": "Tracking.", "highlights": ["Built it"]}],
    "languages": [{"language": "English", "fluency": "Fluent"}],
    "customSections": [{"title": "Service delivery leadership", "text": "Managed APAC delivery."}],
}


def test_a_parser_fragment_becomes_a_draft_the_way_the_browser_used_to_do_it():
    d = rs.fragment_to_canvas(FRAGMENT)
    assert d["personal"]["location"] == "Pune, MH, IN" and d["personal"]["linkedin"].endswith("/a")
    job = d["experience"][0]
    assert job["current"] == "true" and job["end"] == ""
    assert job["start"] == "2021"                                  # "2021-3": the year, no month invented
    assert job["description"] == "Leads squads.\n• Led it\n• Cut costs"
    assert d["experience"][1]["end"] == "2019" and d["experience"][1]["yearOnly"] == "true"   # month 13 is dropped
    assert d["education"][0]["degree"] == "BSc Computer Science"
    assert d["skills"] == ["Excel", "SQL", "Leadership"]                              # a group's keywords, no repeats
    assert d["certifications"][0]["date"] == "2019-05"
    assert d["projects"][0]["description"] == "Tracking.\n• Built it"
    assert [o["kind"] for o in d["others"]] == ["language", "custom"]
    assert d["others"][1]["section"] == "Service delivery leadership"
    assert d["experience"][0]["id"] != d["experience"][1]["id"]


def test_a_finished_part_fills_only_what_is_empty():
    first = rs.apply_parsed(None, {"basics": {"email": "a@x.co", "phone": "123"}}, "contact")
    assert rs.to_canvas(first)["personal"]["email"] == "a@x.co"
    typed = rs.to_canvas(first)
    typed["personal"]["phone"] = "999"
    typed["summary"] = "My own summary"
    stored = rs.from_canvas(typed, first)
    after_basics = rs.apply_parsed(stored, FRAGMENT, "basics")
    p = rs.to_canvas(after_basics)["personal"]
    assert p["phone"] == "999" and p["email"] == "a@x.co" and p["name"] == "Anita Rao"   # typed kept, empty filled
    after_exp = rs.to_canvas(rs.apply_parsed(after_basics, FRAGMENT, "experience"))
    assert after_exp["summary"] == "My own summary" and len(after_exp["experience"]) == 2
    assert after_exp["projects"] == []                                                      # not this part's section
    again = rs.to_canvas(rs.apply_parsed(rs.from_canvas(after_exp, after_basics), FRAGMENT, "experience"))
    assert again["experience"] == after_exp["experience"]                                   # nothing is added twice


def test_a_save_before_the_browser_has_the_parsed_data_does_not_wipe_it():
    parsed = rs.apply_parsed(None, FRAGMENT, "experience")        # experience part done, extras still pending
    parts = {"experience": "complete", "extras": "pending"}
    stale = rs.empty_canvas()                                     # the browser has not seen the experience part yet
    stale["skills"] = ["Typed skill"]
    waiting = rs.waiting_sections(parts, True, [])
    saved = rs.to_canvas(rs.merge_save(parsed, stale, waiting))
    assert saved["skills"] == ["Typed skill"]                      # typed while its part is pending: kept
    assert len(saved["experience"]) == 2                           # finished, not yet taken: not wiped
    assert saved["summary"] == "Eight years in retail."
    taken = rs.waiting_sections(parts, True, ["experience"])       # the browser has merged it: its value rules
    emptied = rs.to_canvas(rs.merge_save(parsed, stale, taken))
    assert emptied["experience"] == [] and emptied["summary"] == ""
    nothing_waiting = rs.waiting_sections({"experience": "complete"}, False, ["experience"])
    done = rs.to_canvas(rs.merge_save(parsed, stale, nothing_waiting))
    assert done["experience"] == []                                # nothing pending: the user can empty a section


def test_waiting_sections():
    parts = {"contact": "complete", "basics": "pending", "experience": "pending", "extras": "complete"}
    assert rs.waiting_sections(parts, True, ["contact"]) == ["personal", "summary", "experience", "education",
                                                             "projects", "skills", "certifications", "others"]
    assert rs.waiting_sections(parts, True, ["contact", "extras"]) == ["personal", "summary", "experience", "education"]
    assert rs.waiting_sections({"basics": "pending"}, False) == []
    assert rs.waiting_sections({"basics": "failed"}, False) == []


def test_the_export_is_plain_json_resume():
    out = rs.export(rs.from_canvas(DRAFT), "public", "2026-11-06T00:00:00+00:00")
    text = json.dumps(out)
    assert rs.X not in text and '"e1"' not in text and '"id"' not in text
    assert out["basics"]["name"] == "Anita Rao"
    assert out["work"][0]["highlights"] == ["Led the programme", "Cut costs by 20%"]
    assert out["skills"] == [{"name": "Excel"}, {"name": "SQL"}, {"name": "Stakeholder management"}]
    assert out["meta"]["cvsmith"]["privacy"] == "public" and out["meta"]["cvsmith"]["customSections"][0]["description"]
    assert out["$schema"].endswith("schema.json") and "projects" in out and "volunteer" in out


def test_year_only_dates_and_ongoing_roles_are_read_as_the_browser_used_to():
    d = rs.fragment_to_canvas({
        "work": [{"name": "A", "position": "P", "startDate": "2018", "endDate": "2020"},
                 {"name": "B", "position": "Q", "startDate": "2020-05", "current": True, "endDate": "2021"}],
        "education": [{"institution": "U", "startDate": "2010", "endDate": "2014-06"}],
        "awards": [{"title": "Prize", "date": "2019"}],
    })
    assert d["experience"][0]["yearOnly"] == "true"                                  # only years given
    assert d["experience"][1]["current"] == "true" and d["experience"][1]["end"] == ""   # ongoing: no end date kept
    assert d["experience"][1]["yearOnly"] == ""
    assert d["education"][0]["yearOnly"] == ""                                       # one date has a month
    assert d["others"][0]["kind"] == "award" and d["others"][0]["yearOnly"] == "true"


def test_dates_that_cannot_be_understood_are_dropped_and_an_empty_fragment_is_an_empty_draft():
    d = rs.fragment_to_canvas({"work": [{"name": "A", "position": "P", "startDate": "Spring", "endDate": "2020-13"}]})
    assert d["experience"][0]["start"] == "" and d["experience"][0]["end"] == "2020"
    empty = rs.fragment_to_canvas({})
    rest = {k: v for k, v in empty.items() if k != "personal"}
    assert rest == {k: v for k, v in rs.empty_canvas().items() if k != "personal"}
