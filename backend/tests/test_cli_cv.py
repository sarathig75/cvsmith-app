from app.cli import bullet_report


def test_bullet_report_gives_counts_and_verbs_only():
    text = "- Led a team of five engineers to deliver the new platform on time\n- Built x"
    rows = bullet_report({"experience": [{"description": text}], "projects": [{"description": ""}]})
    assert rows == [("experience 1", [13, 2], ["led", "built"]), ("projects 1", [], [])]


def test_bullet_report_copes_with_no_content():
    assert bullet_report(None) == []


def test_suggestion_line_is_numbers_only():
    from types import SimpleNamespace
    from datetime import datetime
    from app.cli import suggestion_line
    row = SimpleNamespace(created_at=datetime(2026, 11, 5, 9, 30), field="experience", status="unchanged",
                          changed=False, original_text="• Led a small team", suggested_text="• Led a small team")
    line = suggestion_line(row, None)
    assert "bullets 1->1" in line and "in-range 0%->0%" in line and "lost-details=False" in line
    assert "team" not in line
