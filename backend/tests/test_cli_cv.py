from app.cli import bullet_report


def test_bullet_report_gives_counts_and_verbs_only():
    text = "- Led a team of five engineers to deliver the new platform on time\n- Built x"
    rows = bullet_report({"experience": [{"description": text}], "projects": [{"description": ""}]})
    assert rows == [("experience 1", [13, 2], ["led", "built"]), ("projects 1", [], [])]


def test_bullet_report_copes_with_no_content():
    assert bullet_report(None) == []
