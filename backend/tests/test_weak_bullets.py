"""The bullets that hold back the wording checks (GET /api/suggestions/weak-bullets)."""
from app.services.weak_bullets import weak_bullets
from tests.conftest import grant
from tests.test_ats import cv_content

GOOD = ("• Led a team of 5 engineers to cut costs by 20% across three product lines in the region.\n"
        "• Built a monitoring platform that reduced incident response time by 35% for all of the teams.")


def content_with(description, **over):
    c = cv_content(**over)
    c["experience"][0]["id"] = "e1"
    c["experience"][0]["description"] = description
    return c


def test_a_cv_whose_wording_checks_pass_lists_nothing():
    assert weak_bullets(content_with(GOOD)) == []


def test_short_filler_and_weak_opening_bullets_are_listed_with_why():
    description = ("• Drive monthly audits.\n"
                   "• Responsible for the knowledge management sessions within the team and the business users.\n"
                   "• Led a team of 5 engineers to cut costs by 20% across three product lines in the region.")
    out = weak_bullets(content_with(description))
    by_text = {b["text"]: b for b in out}
    short = by_text["Drive monthly audits."]
    assert short["entry_id"] == "e1" and short["field"] == "experience"
    assert "short" in short["kinds"] and "Only 3 words" in short["reasons"][0]
    filler = next(b for t, b in by_text.items() if t.startswith("Responsible for"))
    assert "filler" in filler["kinds"] and "verb" in filler["kinds"]
    assert not any(b["text"].startswith("Led a team") for b in out)       # a good bullet is never listed


def test_a_verb_over_the_limit_lists_only_the_bullets_past_the_fourth():
    bullet = "• Led a team of 5 engineers to cut costs by 20% across product line {} in the whole region."
    out = weak_bullets(content_with("\n".join(bullet.format(i) for i in range(6))))
    assert [b["text"] for b in out if "repeat" in b["kinds"]] == [bullet[2:].format(4), bullet[2:].format(5)]


def test_the_route_needs_credits_and_lists_the_saved_cv(client, auth):
    description = "• Drive monthly audits.\n" + GOOD.split("\n")[0]
    assert client.patch("/api/cv", headers=auth[0], json={"content": content_with(description)}).status_code == 200
    assert client.get("/api/suggestions/weak-bullets", headers=auth[0]).status_code == 402
    grant(client, "suggestion", 1)
    r = client.get("/api/suggestions/weak-bullets", headers=auth[0])
    assert r.status_code == 200, r.text
    assert [b["text"] for b in r.json()] == ["Drive monthly audits."]
