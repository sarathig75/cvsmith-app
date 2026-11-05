"""CV strength (how complete the CV is) and the dashboard state. Contract: docs/API_CONTRACT.md."""
from typing import Any, Dict, List, Optional

from app.models.cv import CV
from app.services.ats import facts as facts_mod
from app.services.ats.facts import Facts, parse_date

SECTIONS = ("contact", "summary", "experience", "education", "skills", "projects", "others")
LABELS = {"contact": "Contact and headline", "summary": "Professional summary", "experience": "Work experience",
          "education": "Education", "skills": "Skills", "projects": "Projects",
          "others": "Certifications and others"}
# Contact is name, email, phone and headline (5 each). The email may come from the account the user registered with.
MAX_POINTS = {"contact": 20, "summary": 10, "experience": 30, "education": 10, "skills": 10,
              "projects": 10, "others": 10}


def _role_complete(r) -> bool:
    return bool(r.title and r.company and parse_date(r.start) and (r.current or parse_date(r.end)))


def _role_gaps(r) -> List[str]:
    gaps = []
    if not r.title:
        gaps.append("job title")
    if not r.company:
        gaps.append("employer")
    if not parse_date(r.start):
        gaps.append("start date")
    if not (r.current or parse_date(r.end)):
        gaps.append("end date")
    return gaps


def _list(items: List[str]) -> str:
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " and " + items[-1]


def _points(f: Facts, account_email: str = "") -> Dict[str, int]:
    contact = 5 * sum(1 for v in (f.name, f.email or account_email, f.phone, f.headline) if v)
    roles_done = any(_role_complete(r) for r in f.roles)
    return {
        "contact": contact,
        "summary": 10 if f.summary else 0,
        "experience": 30 if roles_done else 10 if f.roles else 0,
        "education": 10 if f.education_count else 0,
        "skills": round(10 * min(len(f.skills), 5) / 5),
        "projects": 10 if f.project_count else 0,
        "others": 10 if (f.certification_count or f.other_count) else 0,
    }


def _advice(key: str, f: Facts, account_email: str = "") -> str:
    """What exactly is missing in an incomplete section, so the dashboard never has to guess."""
    if key == "contact":
        missing = [label for label, v in (("name", f.name), ("email", f.email or account_email),
                                          ("phone number", f.phone), ("headline", f.headline)) if not v]
        text = f"Add your {_list(missing)}."
        if "headline" in missing:
            text += " The headline is the line under your name that says what you do."
        return text
    if key == "experience":
        if not f.roles:
            return "Add a role with its job title, employer and dates."
        r = min(f.roles, key=lambda x: len(_role_gaps(x)))  # the role that is closest to complete
        gaps = _role_gaps(r)
        if gaps == ["start date", "end date"]:
            what = "start and end dates"
        else:
            what = _list(gaps)
        if r.title and r.company:
            who = f"your role as {r.title} at {r.company}"
        elif r.title:
            who = f"your role as {r.title}"
        elif r.company:
            who = f"your role at {r.company}"
        else:
            who = "your role"
        return f"Add the {what} to {who}."
    if key == "skills":
        return f"Add {5 - min(len(f.skills), 5)} more skill{'s' if 5 - len(f.skills) != 1 else ''} (at least 5)."
    return {
        "summary": "Write a short professional summary.",
        "education": "Add your education.",
        "projects": "Add a project.",
        "others": "Add a certification, language or award.",
    }[key]


# Where in the Canvas each area is fixed (the frontend's PreviewTarget names).
TARGETS = {"contact": "personal", "summary": "summary", "experience": "experience", "education": "education",
           "skills": "skills", "projects": "projects", "others": "others"}
CONTACT_ADVICE = {
    "name": ("Name", "Add your name."),
    "email": ("Email", "Add your email."),
    "phone": ("Phone number", "Add your phone number."),
    "headline": ("Headline", "Add your headline. The headline is the line under your name that says what you do."),
}


def _issues(key: str, f: Facts, points: int, account_email: str = "") -> List[Dict[str, Any]]:
    """Every thing that still costs points in an incomplete area, one by one: the points it would add, a short
    name, what to change, and the Canvas section where it is fixed."""
    target = TARGETS[key]

    def issue(label: str, gain: int, advice: str) -> Dict[str, Any]:
        return {"label": label, "points": gain, "advice": advice, "target": target}

    if key == "contact":
        have = {"name": f.name, "email": f.email or account_email, "phone": f.phone, "headline": f.headline}
        return [issue(CONTACT_ADVICE[part][0], 5, CONTACT_ADVICE[part][1])
                for part in ("name", "email", "phone", "headline") if not have[part]]
    gain = MAX_POINTS[key] - points
    if key == "experience":
        label = "A role" if not f.roles else "Role details"
        return [issue(label, gain, _advice(key, f, account_email))]
    if key == "skills":
        return [issue("At least 5 skills", gain, _advice(key, f, account_email))]
    label = {"summary": "Professional summary", "education": "Education", "projects": "A project",
             "others": "A certification, language or award"}[key]
    return [issue(label, gain, _advice(key, f, account_email))]


def cv_strength(content: Optional[Dict[str, Any]], account_email: str = "") -> Dict[str, Any]:
    """`account_email` is the address the user registered with: it stands in when the CV gives none."""
    f = facts_mod.from_content(content)
    points = _points(f, account_email)
    percent = sum(points.values())
    sections: List[Dict[str, Any]] = [
        {"key": k, "label": LABELS[k], "points": points[k], "max": MAX_POINTS[k],
         "complete": points[k] >= MAX_POINTS[k],
         "advice": None if points[k] >= MAX_POINTS[k] else _advice(k, f, account_email),
         "issues": [] if points[k] >= MAX_POINTS[k] else _issues(k, f, points[k], account_email)}
        for k in SECTIONS
    ]
    gaps = [(MAX_POINTS[k] - points[k], i, k) for i, k in enumerate(SECTIONS) if points[k] < MAX_POINTS[k]]
    next_step = None
    if gaps:
        gain, _, key = sorted(gaps, key=lambda g: (-g[0], g[1]))[0]
        # The first issue of the area with the biggest gain; its points are that one issue's, not the whole area's.
        first = next(s for s in sections if s["key"] == key)["issues"][0]
        next_step = {"section": key, "points": first["points"], "text": first["advice"], "target": first["target"]}
    return {"percent": percent, "sections": sections, "next_step": next_step}


def state_of(cv: Optional[CV]) -> str:
    if cv is None:
        return "no_cv"
    if cv.content:
        return "ready"
    if cv.parsing_status in ("pending", "in_progress"):
        return "parsing"
    if cv.parsing_status == "failed":
        return "needs_details"
    return "ready"
