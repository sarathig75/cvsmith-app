"""Admin commands until there is an admin page (Week 10).

    python -m app.cli invites add a@example.com b@example.com --note "pilot"
    python -m app.cli invites remove a@example.com
    python -m app.cli invites list
    python -m app.cli users grant-credits a@example.com --suggestions 20 --exports 1 --alignments 1
    python -m app.cli cv bullets a@example.com
    python -m app.cli cv suggestions a@example.com
    python -m app.cli suggestions report [--weeks 4]
    python -m app.cli unmatched report [--min-count 5]
    python -m app.cli unmatched ignore <kind> "<term>"
    python -m app.cli unmatched resolve <kind> "<term>"

On the server: docker compose -f deploy/docker-compose.prod.yml exec backend python -m app.cli ...
"""
import argparse
import sys
from typing import List, Optional

from app.database import SessionLocal
from sqlalchemy import select

from app.models.cv import CV
from app.models.suggestion import Suggestion
from app.models.user import User
from app.services.ats import facts as facts_mod, text as ats_text
from app.services.suggestion_guard import drops_details, unlisted_capitalised
from app.services.suggestion_quality import _share_in_range
from app.services import credits_service, invite_service, learning_service
from app.models.unmatched import UNMATCHED_KINDS


def _suggestions_report(weeks: int) -> int:
    with SessionLocal() as db:
        report = learning_service.suggestion_report(db, weeks=weeks)
    print("field\tweek (Monday)\taccepted\tdeclined\tunchanged\tpending\tedited_after_accept")
    for (field, week), c in sorted(report.items()):
        cols = [c["accepted"], c["declined"], c["unchanged"], c["pending"], c["edited_after_accept"]]
        print("\t".join([field, week] + [str(n) for n in cols]))
    if not report:
        print("(no changed suggestions in this period)")
    return 0


def _unmatched(args) -> int:
    with SessionLocal() as db:
        if args.action == "report":
            rows = learning_service.unmatched_report(db, min_count=args.min_count)
            for r in rows:
                print(f"{r.kind}\t{r.term}\t{r.count}\t{r.first_seen_at:%Y-%m-%d}\t{r.last_seen_at:%Y-%m-%d}")
            print(f"{len(rows)} open term(s) seen at least {args.min_count} times")
        else:
            status = "ignored" if args.action == "ignore" else "resolved"
            found = learning_service.set_unmatched_status(db, args.kind, args.term, status)
            print(f"{status}: {args.kind} '{args.term}'" if found else f"not found: {args.kind} '{args.term}'")
    return 0


def _grant_credits(email: str, suggestions: int, exports: int, alignments: int) -> int:
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email.strip().lower()))
        if user is None:
            print(f"not found: {email}")
            return 1
        for kind, count in (("suggestion", suggestions), ("export", exports), ("alignment", alignments)):
            credits_service.grant(db, user, kind, count, "admin_grant")
        print(f"{user.email}: {user.suggestion_credits} suggestion credits, {user.export_tokens} exports, "
              f"{user.alignment_tokens} alignments")
    return 0


def bullet_report(content: Optional[dict]) -> List[tuple]:
    """Per job and project: (label, words per bullet, opening verbs). No CV text."""
    rows = []
    c = content if isinstance(content, dict) else {}
    for kind in ("experience", "projects"):
        for n, entry in enumerate(c.get(kind) or [], 1):
            bullets = facts_mod.bullets_of(entry.get("description") or "") if isinstance(entry, dict) else []
            rows.append((f"{kind} {n}", [ats_text.word_count(b) for b in bullets],
                         [ats_text.opening_word(b) for b in bullets]))
    return rows


def _cv_bullets(email: str) -> int:
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email.strip().lower()))
        cv = db.scalar(select(CV).where(CV.user_id == user.id)) if user else None
        if cv is None:
            print(f"no CV found for {email}")
            return 1
        rows = bullet_report(cv.content)
        for label, words, verbs in rows:
            print(f"{label}: {len(words)} bullets, words {words}, verbs {verbs}")
        counts = [n for _, words, _ in rows for n in words]
        ok = sum(1 for n in counts if 15 <= n <= 30)
        print(f"{ok} of {len(counts)} bullets are 15 to 30 words (the check wants 80%)")
    return 0


def suggestion_line(row, cv_content: Optional[dict]) -> str:
    """One stored suggestion as numbers only: why a rewrite may not have been offered or applied."""
    old, new = facts_mod.bullets_of(row.original_text), facts_mod.bullets_of(row.suggested_text)
    missing = len(unlisted_capitalised(row.suggested_text, row.original_text, cv_content)) if row.changed else 0
    return (f"{row.created_at:%m-%d %H:%M} {row.field} {row.status} changed={row.changed} "
            f"words {len(row.original_text.split())}->{len(row.suggested_text.split())} "
            f"bullets {len(old)}->{len(new)} in-range {_share_in_range(old):.0%}->{_share_in_range(new):.0%} "
            f"lost-details={drops_details(row.original_text, row.suggested_text, row.field)} "
            f"unlisted-names={missing}")


def _cv_suggestions(email: str) -> int:
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email.strip().lower()))
        cv = db.scalar(select(CV).where(CV.user_id == user.id)) if user else None
        if cv is None:
            print(f"no CV found for {email}")
            return 1
        rows = db.scalars(select(Suggestion).where(Suggestion.user_id == user.id)
                          .order_by(Suggestion.created_at.desc()).limit(20)).all()
        for row in rows:
            print(suggestion_line(row, cv.content))
        print(f"{len(rows)} most recent suggestions")
    return 0


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="group", required=True)
    invites = sub.add_parser("invites", help="who may sign up while INVITE_ONLY is on")
    actions = invites.add_subparsers(dest="action", required=True)
    add = actions.add_parser("add")
    add.add_argument("emails", nargs="+")
    add.add_argument("--note")
    rm = actions.add_parser("remove")
    rm.add_argument("emails", nargs="+")
    actions.add_parser("list")

    users = sub.add_parser("users", help="account settings for testing")
    users_actions = users.add_subparsers(dest="action", required=True)
    grant = users_actions.add_parser("grant-credits", help="add credits or tokens (testing, until payments exist)")
    grant.add_argument("email")
    grant.add_argument("--suggestions", type=int, default=0)
    grant.add_argument("--exports", type=int, default=0)
    grant.add_argument("--alignments", type=int, default=0)

    cv_cmd = sub.add_parser("cv", help="look at a user's CV (numbers only)")
    cv_cmd.add_argument("action", choices=["bullets", "suggestions"])
    cv_cmd.add_argument("email")

    suggestions = sub.add_parser("suggestions", help="counts of what users did with suggestions")
    suggestions.add_argument("action", choices=["report"])
    suggestions.add_argument("--weeks", type=int, default=4)

    unmatched = sub.add_parser("unmatched", help="ATS terms the checks did not recognise")
    unmatched_actions = unmatched.add_subparsers(dest="action", required=True)
    report = unmatched_actions.add_parser("report")
    report.add_argument("--min-count", type=int, default=5)
    for name in ("ignore", "resolve"):
        term_action = unmatched_actions.add_parser(name)
        term_action.add_argument("kind", choices=UNMATCHED_KINDS)
        term_action.add_argument("term")
    args = parser.parse_args(argv)

    if args.group == "users":
        return _grant_credits(args.email, args.suggestions, args.exports, args.alignments)
    if args.group == "cv":
        return _cv_bullets(args.email) if args.action == "bullets" else _cv_suggestions(args.email)
    if args.group == "suggestions":
        return _suggestions_report(args.weeks)
    if args.group == "unmatched":
        return _unmatched(args)

    with SessionLocal() as db:
        if args.action == "add":
            done = invite_service.add(db, args.emails, args.note)
            print(f"Invited {len(done)}: {', '.join(done) or '(all were already invited)'}")
        elif args.action == "remove":
            done = invite_service.remove(db, args.emails)
            print(f"Removed {len(done)}: {', '.join(done) or '(none were invited)'}")
        else:
            rows = invite_service.list_all(db)
            for r in rows:
                print(f"{r.email}\t{r.created_at:%Y-%m-%d}\t{r.note or ''}")
            print(f"{len(rows)} invited")
    return 0


if __name__ == "__main__":
    sys.exit(main())
