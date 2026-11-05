# CVSmith handoff

Updated: 2026-11-04 · Last commit on main: f1765e6 Merge pull request #5 (credits, ATS lock and teaser).
Open: PR #6 `claude/credits-visible` (dark navy look, credits chip, buy prompt, Dashboard/Prices changes, router flags, this note) and
branch `claude/parse-project-sections` (parsing fix, no PR yet).
Pilot not deployed. Nobody can buy anything yet: Razorpay is not built.

## Product decisions (stable)
- `docs/API_CONTRACT.md` is binding: change the contract first, then the code. Pricing is in "Pricing and payments, India launch".
- **Login = one-time 6-digit email code** + Google sign-in; no passwords in Release 1. Email: Resend over SMTP.
- **Pricing (India first, INR, GST added on top, rate is configuration `GST_RATE_PERCENT`, no default, stored per purchase):**
  PDF download and the ATS score (ring, bars) free; 1 free suggestion per month (UTC); 20 suggestion credits Rs. 149
  (no expiry date); JSON export Rs. 199 each; job alignment Rs. 199 each. The Pro plan ($9.99) is retired
  (`users.plan` stays, unused).
- **A suggestion's credit is taken when the user accepts it** (free one first). Export and alignment tokens are taken
  before the work and given back if it fails. Money refunds are automatic when a paid item cannot be granted; unused items
  are refunded on request within 7 days.
- **Look: dark navy, always on** (approved mock https://claude.ai/artifact/RWqyTLqT9GiUYWsffFBxKc; values in `frontend/tailwind.config.js`,
  table in `docs/CVSmith_UI_Design_System.md`). CV preview, PDF and the landing CV samples stay white. Score colours (option B):
  neutral ring, bars by level (green 80+, amber 50-79, orange under 50), never blue; each bar shows its percentage.
  CV strength and ATS cards share one layout (ring + bars for areas to improve). "Free" and the price are the same pill.
- **ATS score details need credits** (balance above 0): the server withholds the checks and fix texts and sends a teaser
  (counts, first 7 words of the biggest fix, free date fix). The date fix stays free. Approved mock:
  https://claude.ai/artifact/F8Ty7fzUoMEzvmu7zDQW27. With credits the verb and filler checks show "Accept N suggested
  improvements" (suggestions written when the panel opens, charged on accept). Summary and headline keep the 💡.
- Outside-India preview and interest button: PARKED. Release metric "Pro conversion" is now "users who buy anything" (>10%).
- Parsing keeps the candidate's wording (`claude-sonnet-5-5`); writing rules apply to 💡 only (`.claude/skills/cv-house-style`,
  copy in `backend/app/prompts/`, test-synced).
- Rule-based suggestions (`SUGGESTION_RULES_FIRST`, default off): mechanical fixes and an "already fine" gate for job and
  project descriptions run before the AI. Not yet compared with the AI's results.
- One CV per user, public by default. PDF/DOCX only; the uploaded file is deleted once parsed. Job spec text is never stored.
- Pilot: ≤25 testers in India, invited emails only (`INVITE_ONLY`), `deploy/docker-compose.prod.yml`, guide `docs/DEPLOY.md`.
- Events (`docs/FUNNEL.md`) hold no CV content. AI calls record token counts (numbers only) on `suggestion_requested`,
  `parsing_finished`, `alignment_run`; `source` is `ai`, `rules` or `cached`.

## Current state
- Backend: pytest all passing, flake8 clean; migrations up to 0012. Frontend: type-check clean, vitest 177/177 on
  `claude/credits-visible` (172 on the parsing branch, which is cut from main), build OK (2026-11-04). CI was green on #5.
  Logged-in pages of the dark look were checked by the user on the laptop only in part; not in a browser by me.
- Open: PR #6 `claude/credits-visible` (see above). Branch `claude/parse-project-sections` (`13ae778`): parser fix, tested on one
  real CV with the real Claude API; needs a PR and the user's re-upload of the CV to see it.
- Google sign-in: consent screen in Testing, origin `http://localhost:5173` only. Privacy notice is a DRAFT with placeholders.
- Credits only come from `python -m app.cli users grant-credits <email> --suggestions 20 --exports 1 --alignments 1`.

## Done this session (2026-11-04)
- #3 (304db79): token counts in events; rule-based suggestions behind a setting.
- #4 (47fce78): pricing contract and Week 10 plan for Razorpay (docs only).
- #5 (f1765e6): credits and tokens (migration 0012, ledger, `GET /api/billing/balance`, `PAYMENT_REQUIRED`), charge on accept,
  ATS lock and teaser, Prices page, frontend switched from Pro to credits; fixed a timing race in the ATS score tests.
- PR #6 (open): dark navy look (option B score colours), header chip with credits, exports and alignments, "Buy …" button in the
  payment prompt that opens Prices with that card selected, Prices cards that highlight on hover, Dashboard cards (ring + bars,
  "Update CV" / "New CV"), "Free" tag, a fix so a locked ATS score never says "Every check passes", router v7 flags, setup guide.
- Parsing fix (branch, no PR): found with the user's own two-column CV. "Key project experience" and "Service delivery leadership"
  all went into a 4,924-character summary, so Projects was empty and the ATS checks saw no bullets. Now: one project per item
  (name from the item's own words, text as written), career-wide sections as `customSections` (shown under Others with their
  own heading), summary = profile only, project text never dropped. Result on that CV: summary 671 characters, 8 projects, strength
  100%, ATS 85 (content checks). Contract note added. Not compared on other CVs yet.

## Next steps
1. Merge PR #6 (CI first); open the PR for `claude/parse-project-sections`; both touch different files.
   Then test the parsing fix on the other test CVs (Drive folder "CVSmith"), especially CVs with a "Projects" section.
2. User tests on the laptop: `git checkout main && git pull`, `docker compose restart`, grant credits, check the ATS panel in
   both states (no credits / credits), accept suggestions, the header chip, the Align prompt.
3. Razorpay (needs the user's account): orders, verify, webhook, `purchases`, receipt email, automatic refund; then the prompt
   button opens checkout directly. Needs GST decisions below.
4. If two-column CVs keep parsing badly, build a column-aware text extraction (or send the PDF itself to Claude); pypdf mixes
   the column order, which is why the parser rules needed extra wording. Remaining content issues on that CV (contact location,
   filler phrases, bullet length) are the user's to fix.
5. Compare rule-based and AI suggestions (`python -m evals.run_suggestions --repeats 2`) before turning the rules on.
6. Use the token events to cost a suggestion, a parse and an alignment; check the prices against it.
7. Terms, refund policy, final privacy notice, grievance contact; Razorpay business verification; domain; pilot go-live.
8. Phone layouts of the dashboard, Prices page, header chip and ATS panel.
9. Update `cv-house-style.zip` on claude.ai if the rules change (it is untracked in the repo folder: do not commit).

## Open questions for the user
- GST (accountant): registration, GSTIN, invoice format, foreign buyers. Which domain? Operator name, contact email, law for the privacy notice.
- Retention: keep `purchases` rows without the user link for the tax period after an account is deleted (proposed).
- Does the single 💡 button charge on accept too? (contract says yes; built that way.)
- Older: summary growth limit for positioning statements; related job families for B5; any other automatic "Fix all" fix.

## Setup notes
- Pull, then `docker compose restart` (migrations run on start); `docker compose up -d --build` after dependency changes.
  A new PC needs a root `.env` (git-ignored) with `ANTHROPIC_API_KEY` and `GOOGLE_OAUTH_CLIENT_ID`; after any `.env` change run
  `docker compose up -d`. Login codes: `docker compose logs backend`. Local problems: `local-troubleshoot` skill.
- Cloud container: `cd backend && python3.11 -m venv .venv && .venv/bin/pip install -r requirements.txt`; frontend `npm install`.
  Tests fake Postgres, Redis, email, Chromium and Claude. Never commit or print keys. Test CVs are real people's: never commit them.
- PDF needs Chromium (`PDF_CHROMIUM_PATH`) and the frontend at `PDF_TEMPLATE_URL`.
- The cloud container cannot reach `developer.gst.gov.in`; the GST portal API was not checked (no integration planned for Release 1).
- CI queued for several minutes once today (no cause visible from the repo); a rerun on the next push went through.
