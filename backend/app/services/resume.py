"""The one stored CV: an extended JSON Resume (`cvs.resume`), and the only code that converts it.

Contract: docs/API_CONTRACT.md, "One stored CV (stage 8)". Three views of the same data, all made here:
- the stored resume: JSON Resume plus CVSmith extras under the key `x-cvsmith` (per entry `id`, `current`, `yearOnly`,
  anything else the Canvas keeps; at the top level `version`, `customSections`, `othersOrder`, `extra`);
- the Canvas draft (`to_canvas` / `from_canvas`): the shape the screens, the score, suggestions, Align and the PDF
  read (frontend/src/types/cvDraft.ts);
- the plain export (`export`): the stored resume without `x-cvsmith` and the ids.
A parser fragment becomes part of the stored resume through `apply_parsed` (empty fields and lists only).
"""
import copy
import re
import uuid
from typing import Any, Dict, List, Optional

X = "x-cvsmith"
VERSION = 1
BULLET = re.compile(r"^\s*[•\-*]\s*")
DATE = re.compile(r"^(\d{4})(?:-(\d{2}))?")
SCHEMA_URL = "https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json"

# The parser's parts and the Canvas sections each fills (the browser's PART_SECTIONS used to say this).
PART_SECTIONS = {
    "contact": ["personal"],
    "basics": ["personal"],
    "experience": ["summary", "experience", "education"],
    "extras": ["projects", "skills", "certifications", "others"],
}
PERSONAL_KEYS = ("name", "headline", "email", "phone", "location", "linkedin", "portfolio")
ENTRY_KEYS = {
    "experience": ("title", "company", "start", "end", "current", "yearOnly", "description"),
    "projects": ("name", "url", "start", "end", "yearOnly", "description"),
    "education": ("degree", "school", "start", "end", "score", "yearOnly"),
    "certifications": ("name", "issuer", "date", "yearOnly"),
}
SECTIONS = ("personal", "summary", "experience", "projects", "education", "skills", "certifications", "others")


def _s(v: Any) -> str:
    return v.strip() if isinstance(v, str) else ""


def _list(v: Any) -> List[Dict[str, Any]]:
    return [e for e in v if isinstance(e, dict)] if isinstance(v, list) else []


def empty_canvas() -> Dict[str, Any]:
    return {"personal": {k: "" for k in PERSONAL_KEYS}, "summary": "", "experience": [], "projects": [],
            "education": [], "skills": [], "certifications": [], "others": []}


# --- text: one description block <-> summary + highlights ------------------------------------------------------

def _split(text: str) -> Dict[str, Any]:
    """Lines starting with a bullet are highlights, the rest the summary."""
    summary, highlights = [], []
    for line in (text or "").splitlines():
        if not line.strip():
            continue
        (highlights if BULLET.match(line) else summary).append(BULLET.sub("", line).strip())
    return {"summary": "\n".join(summary), "highlights": highlights}


def _join(summary: Any, highlights: Any) -> str:
    lines = [_s(summary)] + [f"• {_s(h)}" for h in (highlights if isinstance(highlights, list) else [])]
    return "\n".join(x for x in lines if x and x != "•")


def _text_out(text: Any, summary_key: str = "summary") -> Dict[str, Any]:
    """summary + highlights for a description, and the text itself in the extras when splitting would change it
    (blank lines, other bullet marks, a plain line after a bullet): the user's own text always comes back as written."""
    text = text if isinstance(text, str) else ""
    parts = _split(text)
    out: Dict[str, Any] = {summary_key: parts["summary"], "highlights": parts["highlights"]}
    raw = text if _join(parts["summary"], parts["highlights"]) != text else None
    return {"fields": out, "raw": raw}


def _text_in(entry: Dict[str, Any], summary_key: str = "summary") -> str:
    ext = entry.get(X) if isinstance(entry.get(X), dict) else {}
    if isinstance(ext.get("description"), str):
        return ext["description"]
    return _join(entry.get(summary_key), entry.get("highlights"))


def _clean(d: Dict[str, Any]) -> Dict[str, Any]:
    return {k: v for k, v in d.items() if v not in ("", None, [], {})}


# --- Canvas draft -> stored resume ------------------------------------------------------------------------------

def _entry_ext(entry: Dict[str, Any], mapped: List[str], raw_text: Optional[str] = None) -> Dict[str, Any]:
    """The extras of one entry: its id, flags and any key the Canvas keeps that JSON Resume has no field for."""
    ext = {k: v for k, v in entry.items() if k not in mapped and v not in ("", None)}
    if raw_text is not None:
        ext["description"] = raw_text
    return ext


def _with_ext(base: Dict[str, Any], ext: Dict[str, Any]) -> Dict[str, Any]:
    out = _clean(base)
    if ext:
        out[X] = ext
    return out


def _other_out(e: Dict[str, Any]) -> Dict[str, Any]:
    kind = e.get("kind")
    title, detail = _s(e.get("title")), _s(e.get("detail"))
    ext_keys = ["kind", "title", "detail", "start", "end", "description", "section"]
    if kind == "language":
        return _with_ext({"language": title, "fluency": detail}, _entry_ext(e, ext_keys))
    if kind == "award":
        return _with_ext({"title": title, "awarder": detail, "date": _s(e.get("start")),
                          "summary": _s(e.get("description"))}, _entry_ext(e, ext_keys))
    if kind == "volunteer":
        text = _text_out(e.get("description"))
        return _with_ext({"position": title, "organization": detail, "startDate": _s(e.get("start")),
                          "endDate": _s(e.get("end")), **text["fields"]}, _entry_ext(e, ext_keys, text["raw"]))
    if kind == "interest":
        return _with_ext({"name": title, "keywords": [k.strip() for k in detail.split(",") if k.strip()]},
                         {**_entry_ext(e, ext_keys), **({"detail": detail} if detail != ", ".join(
                             k.strip() for k in detail.split(",") if k.strip()) else {})})
    return _with_ext({"section": _s(e.get("section")), "title": title, "detail": detail,
                      "startDate": _s(e.get("start")), "endDate": _s(e.get("end")),
                      "description": _s(e.get("description"))}, _entry_ext(e, ext_keys))


OTHER_KEYS = (("languages", "language"), ("awards", "award"), ("volunteer", "volunteer"), ("interests", "interest"))
OTHER_SECTION = {"language": "languages", "award": "awards", "volunteer": "volunteer", "interest": "interests"}


def from_canvas(content: Dict[str, Any], base: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """The stored resume for a Canvas draft. `base` is the resume it replaces (kept for extras to come)."""
    c = content if isinstance(content, dict) else {}
    p = c.get("personal") if isinstance(c.get("personal"), dict) else {}
    basics = _clean({
        "name": _s(p.get("name")), "label": _s(p.get("headline")), "email": _s(p.get("email")),
        "phone": _s(p.get("phone")), "url": _s(p.get("portfolio")), "summary": _s(c.get("summary")),
        "location": _clean({"address": _s(p.get("location"))}),
        "profiles": [{"network": "LinkedIn", "url": _s(p.get("linkedin"))}] if _s(p.get("linkedin")) else [],
    })
    work = []
    for e in _list(c.get("experience")):
        text = _text_out(e.get("description"))
        current = e.get("current") == "true"
        ext = _entry_ext(e, ["title", "company", "start", "end", "description"], text["raw"])
        if current and _s(e.get("end")):
            ext["end"] = _s(e.get("end"))  # a current role keeps an end date typed earlier, for when it is unticked
        work.append(_with_ext(
            {"name": _s(e.get("company")), "position": _s(e.get("title")), "startDate": _s(e.get("start")),
             "endDate": "" if current else _s(e.get("end")), **text["fields"]}, ext))
    projects = []
    for e in _list(c.get("projects")):
        text = _text_out(e.get("description"), "description")
        projects.append(_with_ext(
            {"name": _s(e.get("name")), "url": _s(e.get("url")), "startDate": _s(e.get("start")),
             "endDate": _s(e.get("end")), **text["fields"]},
            _entry_ext(e, ["name", "url", "start", "end", "description"], text["raw"])))
    education = [_with_ext(
        {"institution": _s(e.get("school")), "studyType": _s(e.get("degree")), "score": _s(e.get("score")),
         "startDate": _s(e.get("start")), "endDate": _s(e.get("end"))},
        _entry_ext(e, ["school", "degree", "score", "start", "end"])) for e in _list(c.get("education"))]
    skills = [{"name": s.strip()} for s in c.get("skills", []) if isinstance(s, str) and s.strip()]
    certificates = [_with_ext({"name": _s(e.get("name")), "issuer": _s(e.get("issuer")), "date": _s(e.get("date"))},
                              _entry_ext(e, ["name", "issuer", "date"])) for e in _list(c.get("certifications"))]
    by_kind: Dict[str, List[Dict[str, Any]]] = {v: [] for v in OTHER_SECTION.values()}
    custom: List[Dict[str, Any]] = []
    order: List[str] = []
    for e in _list(c.get("others")):
        item = _other_out(e)
        order.append(str(e.get("id", "")))
        if e.get("kind") in OTHER_SECTION:
            by_kind[OTHER_SECTION[e["kind"]]].append(item)
        else:
            custom.append(item)
    extra = {k: v for k, v in c.items() if k not in SECTIONS}
    ext: Dict[str, Any] = {"version": VERSION}
    if custom:
        ext["customSections"] = custom
    if order:
        ext["othersOrder"] = order
    if extra:
        ext["extra"] = extra
    resume: Dict[str, Any] = {"basics": basics, "work": work, "projects": projects, "education": education,
                              "skills": skills, "certificates": certificates, **by_kind, X: ext}
    return {k: v for k, v in resume.items() if v not in ([], {}) or k == X}


# --- stored resume -> Canvas draft ------------------------------------------------------------------------------

def _ext(e: Dict[str, Any]) -> Dict[str, Any]:
    return e.get(X) if isinstance(e.get(X), dict) else {}


def _other_in(kind: str, e: Dict[str, Any]) -> Dict[str, Any]:
    base = {"kind": kind, "section": "", "title": "", "detail": "", "start": "", "end": "", "description": "",
            "yearOnly": ""}
    ext = {k: v for k, v in _ext(e).items() if k != "description"}
    if kind == "language":
        base.update(title=_s(e.get("language")), detail=_s(e.get("fluency")))
    elif kind == "award":
        base.update(title=_s(e.get("title")), detail=_s(e.get("awarder")), start=_s(e.get("date")),
                    description=_s(e.get("summary")))
    elif kind == "volunteer":
        base.update(title=_s(e.get("position")), detail=_s(e.get("organization")), start=_s(e.get("startDate")),
                    end=_s(e.get("endDate")), description=_text_in(e))
    elif kind == "interest":
        keywords = [k for k in (e.get("keywords") or []) if isinstance(k, str)]
        base.update(title=_s(e.get("name")), detail=ext.pop("detail", None) or ", ".join(keywords))
    else:
        base.update(kind="custom", section=_s(e.get("section")),
                    title=_s(e.get("title")), detail=_s(e.get("detail")), start=_s(e.get("startDate")),
                    end=_s(e.get("endDate")), description=_s(e.get("description")))
    return {**base, **ext}


def _defaults(section: str, entry: Dict[str, Any], ext: Dict[str, Any]) -> Dict[str, Any]:
    """An entry with every key the Canvas keeps (empty if unset), then the extras (id, flags, anything else)."""
    return {**{k: "" for k in ENTRY_KEYS[section]}, **entry, **ext}


def to_canvas(resume: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """The Canvas draft of a stored resume; None when there is no resume yet."""
    if not isinstance(resume, dict) or not resume:
        return None
    b = resume.get("basics") if isinstance(resume.get("basics"), dict) else {}
    loc = b.get("location") if isinstance(b.get("location"), dict) else {}
    linkedin = ""
    for pr in _list(b.get("profiles")):
        if _s(pr.get("network")).lower() == "linkedin":
            linkedin = _s(pr.get("url"))
    x = _ext(resume)
    out = empty_canvas()
    out["personal"] = {"name": _s(b.get("name")), "headline": _s(b.get("label")), "email": _s(b.get("email")),
                       "phone": _s(b.get("phone")), "location": _s(loc.get("address")), "linkedin": linkedin,
                       "portfolio": _s(b.get("url"))}
    out["summary"] = _s(b.get("summary"))
    for w in _list(resume.get("work")):
        ext = _ext(w)
        current = ext.get("current") == "true"
        entry = {"title": _s(w.get("position")), "company": _s(w.get("name")), "start": _s(w.get("startDate")),
                 "end": ext.get("end", "") if current else _s(w.get("endDate")), "description": _text_in(w)}
        extras = {k: v for k, v in ext.items() if k not in ("description", "end")}
        out["experience"].append(_defaults("experience", entry, extras))
    for p in _list(resume.get("projects")):
        entry = {"name": _s(p.get("name")), "url": _s(p.get("url")), "start": _s(p.get("startDate")),
                 "end": _s(p.get("endDate")), "description": _text_in(p, "description")}
        out["projects"].append(_defaults("projects", entry, {k: v for k, v in _ext(p).items() if k != "description"}))
    for e in _list(resume.get("education")):
        entry = {"degree": _s(e.get("studyType")), "school": _s(e.get("institution")), "start": _s(e.get("startDate")),
                 "end": _s(e.get("endDate")), "score": _s(e.get("score"))}
        out["education"].append(_defaults("education", entry, _ext(e)))
    for s in _list(resume.get("skills")):
        kws = [k for k in (s.get("keywords") or []) if isinstance(k, str)]
        out["skills"].extend(kws if kws else ([_s(s.get("name"))] if _s(s.get("name")) else []))
    for c in _list(resume.get("certificates")):
        entry = {"name": _s(c.get("name")), "issuer": _s(c.get("issuer")), "date": _s(c.get("date"))}
        out["certifications"].append(_defaults("certifications", entry, _ext(c)))
    items = [_other_in(kind, e) for key, kind in OTHER_KEYS for e in _list(resume.get(key))]
    items += [_other_in("custom", e) for e in _list(x.get("customSections"))]
    order = x.get("othersOrder") if isinstance(x.get("othersOrder"), list) else []
    rank = {oid: i for i, oid in enumerate(order)}
    out["others"] = sorted(items, key=lambda i: rank.get(i.get("id"), len(rank)))
    if isinstance(x.get("extra"), dict):
        out.update(copy.deepcopy(x["extra"]))
    return out


# --- parser fragment -> resume --------------------------------------------------------------------------------

def _date(v: Any) -> str:
    """Keep "YYYY-MM" or "YYYY" as given (never invent a month); anything else becomes blank."""
    m = DATE.match(v) if isinstance(v, str) else None
    if not m:
        return ""
    month = m.group(2) if m.group(2) and 1 <= int(m.group(2)) <= 12 else ""
    return f"{m.group(1)}-{month}" if month else m.group(1)


def _year_only(*dates: Any) -> str:
    given = [d for d in (_date(x) for x in dates) if d]
    return "true" if given and all(re.fullmatch(r"\d{4}", d) for d in given) else ""


def _join_nonempty(parts: List[Any], sep: str) -> str:
    return sep.join(x for x in (_s(p) for p in parts) if x)


def _dedupe(items: List[str]) -> List[str]:
    seen, out = set(), []
    for s in (i.strip() for i in items):
        if s and s.lower() not in seen:
            seen.add(s.lower())
            out.append(s)
    return out


def fragment_to_canvas(r: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """A parser fragment (JSON Resume subset, one or more parts) as a Canvas draft with new entry ids."""
    r = r if isinstance(r, dict) else {}
    b = r.get("basics") if isinstance(r.get("basics"), dict) else {}
    loc = b.get("location") if isinstance(b.get("location"), dict) else {}
    linkedin = ""
    for pr in _list(b.get("profiles")):
        if _s(pr.get("network")).lower() == "linkedin":
            linkedin = _s(pr.get("url"))

    def new(**fields: str) -> Dict[str, Any]:
        return {"id": str(uuid.uuid4()), **fields}

    out = empty_canvas()
    out["personal"] = {"name": _s(b.get("name")), "headline": _s(b.get("label")), "email": _s(b.get("email")),
                       "phone": _s(b.get("phone")),
                       "location": _join_nonempty([loc.get("city"), loc.get("region"), loc.get("countryCode")], ", "),
                       "linkedin": linkedin, "portfolio": _s(b.get("url"))}
    out["summary"] = _s(b.get("summary"))
    for w in _list(r.get("work")):
        cur = bool(w.get("current"))
        out["experience"].append(new(
            title=_s(w.get("position")), company=_s(w.get("name")), start=_date(w.get("startDate")),
            end="" if cur else _date(w.get("endDate")), current="true" if cur else "",
            yearOnly=_year_only(w.get("startDate"), None if cur else w.get("endDate")),
            description=_join(w.get("summary"), w.get("highlights"))))
    for p in _list(r.get("projects")):
        out["projects"].append(new(
            name=_s(p.get("name")), url=_s(p.get("url")), start=_date(p.get("startDate")), end=_date(p.get("endDate")),
            yearOnly=_year_only(p.get("startDate"), p.get("endDate")),
            description=_join(p.get("description"), p.get("highlights"))))
    for e in _list(r.get("education")):
        out["education"].append(new(
            degree=_join_nonempty([e.get("studyType"), e.get("area")], " "), school=_s(e.get("institution")),
            start=_date(e.get("startDate")), end=_date(e.get("endDate")), score=_s(e.get("score")),
            yearOnly=_year_only(e.get("startDate"), e.get("endDate"))))
    skills: List[str] = []
    for s in _list(r.get("skills")):
        kws = [k for k in (s.get("keywords") or []) if isinstance(k, str)]
        skills.extend(kws if kws else [_s(s.get("name"))])
    out["skills"] = _dedupe(skills)
    for c in _list(r.get("certificates")):
        out["certifications"].append(new(name=_s(c.get("name")), issuer=_s(c.get("issuer")), date=_date(c.get("date")),
                                         yearOnly=_year_only(c.get("date"))))

    def other(kind: str, **fields: str) -> Dict[str, Any]:
        return new(**{"kind": kind, "section": "", "title": "", "detail": "", "start": "", "end": "", "description": "",
                      "yearOnly": "", **fields})

    for lang in _list(r.get("languages")):
        out["others"].append(other("language", title=_s(lang.get("language")), detail=_s(lang.get("fluency"))))
    for a in _list(r.get("awards")):
        out["others"].append(other("award", title=_s(a.get("title")), detail=_s(a.get("awarder")),
                                   start=_date(a.get("date")), yearOnly=_year_only(a.get("date")),
                                   description=_s(a.get("summary"))))
    for v in _list(r.get("volunteer")):
        out["others"].append(other("volunteer", title=_s(v.get("position")), detail=_s(v.get("organization")),
                                   start=_date(v.get("startDate")), end=_date(v.get("endDate")),
                                   yearOnly=_year_only(v.get("startDate"), v.get("endDate")),
                                   description=_join(v.get("summary"), v.get("highlights"))))
    for i in _list(r.get("interests")):
        out["others"].append(other("interest", title=_s(i.get("name")),
                                   detail=_join_nonempty(i.get("keywords") or [], ", ")))
    for c in _list(r.get("customSections")):
        out["others"].append(other("custom", section=_s(c.get("title")), description=_s(c.get("text"))))
    return out


def _fill_empty(current: Dict[str, Any], parsed: Dict[str, Any], sections: List[str]) -> Dict[str, Any]:
    """Parsed data into the draft without overwriting anything there: a text only if empty, a list only if empty."""
    out = copy.deepcopy(current)
    for key in sections:
        if key == "personal":
            for k in PERSONAL_KEYS:
                if not _s(out["personal"].get(k)) and parsed["personal"].get(k):
                    out["personal"][k] = parsed["personal"][k]
        elif key == "summary":
            if not _s(out["summary"]):
                out["summary"] = parsed["summary"]
        elif not out.get(key):
            out[key] = parsed[key]
    return out


def apply_parsed(resume: Optional[Dict[str, Any]], fragment: Dict[str, Any], part: str) -> Dict[str, Any]:
    """The stored resume after one finished part of the parse: its sections are filled where still empty."""
    current = to_canvas(resume) or empty_canvas()
    merged = _fill_empty(current, fragment_to_canvas(fragment), PART_SECTIONS.get(part, []))
    return from_canvas(merged, resume)


def merge_save(resume: Optional[Dict[str, Any]], content: Dict[str, Any], waiting: List[str]) -> Dict[str, Any]:
    """The stored resume after the user saves `content`. `waiting` are the sections whose parse part has not finished:
    an empty value from the browser (it has not seen the parsed data yet) does not replace what the parse wrote, but
    something the user typed meanwhile is kept."""
    saved = copy.deepcopy(content) if isinstance(content, dict) else {}
    current = to_canvas(resume)
    if current is None or not waiting:
        return from_canvas(saved, resume)
    merged = {**empty_canvas(), **saved}
    given = saved.get("personal") if isinstance(saved.get("personal"), dict) else {}
    merged["personal"] = {**empty_canvas()["personal"], **given}
    for key in waiting:
        if key == "personal":
            for k in PERSONAL_KEYS:
                if not _s(merged["personal"].get(k)):
                    merged["personal"][k] = current["personal"].get(k, "")
        elif key == "summary":
            if not _s(merged["summary"]):
                merged["summary"] = current["summary"]
        elif not merged.get(key):
            merged[key] = current[key]
    return from_canvas(merged, resume)


def waiting_sections(parts: Dict[str, str], parsing: bool, applied: Optional[List[str]] = None) -> List[str]:
    """Sections the browser has not caught up with: a part still pending while the parse runs, or a part that has
    finished but the browser has not taken yet (`applied` = the parts it has). A save must not wipe these."""
    applied = applied or []
    waiting = {p for p, st in (parts or {}).items()
               if (st == "pending" and parsing) or (st == "complete" and p not in applied)}
    return [sec for part, secs in PART_SECTIONS.items() if part in waiting for sec in secs]


# --- plain export -----------------------------------------------------------------------------------------------

def _strip(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: _strip(v) for k, v in value.items() if k != X}
    if isinstance(value, list):
        return [_strip(v) for v in value]
    return value


def export(resume: Optional[Dict[str, Any]], privacy: str, modified: str) -> Dict[str, Any]:
    """Plain JSON Resume: the stored resume without `x-cvsmith` (ids, flags). Custom sections and the privacy setting
    travel in `meta.cvsmith`, as before."""
    r = resume if isinstance(resume, dict) else {}
    custom = [_clean({"section": e.get("section"), "title": e.get("title"), "detail": e.get("detail"),
                      "startDate": e.get("startDate"), "endDate": e.get("endDate"),
                      "description": e.get("description")})
              for e in _list(_ext(r).get("customSections"))]
    out = _strip(r)
    # blank entries (a job form added and left empty) are not exported
    out = {k: [e for e in v if e not in ({}, "")] if isinstance(v, list) else v for k, v in out.items()}
    out = {k: v for k, v in out.items() if v not in ([], {}, "", None)}
    out["$schema"] = SCHEMA_URL
    out["meta"] = {"version": "v1.0.0", "lastModified": modified,
                   "cvsmith": _clean({"privacy": privacy, "customSections": [c for c in custom if c]})}
    return out
