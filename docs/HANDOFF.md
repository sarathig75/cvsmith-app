# CVSmith handoff

Updated: 2026-11-05 · Last commit on main: d2defa3 Merge pull request #17 (hosted and served added to the action verbs).
Open: nothing (this note is on `claude/handoff-after-17`). #3 to #17 are merged; delete the merged `claude/*` branches when convenient.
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
- **Guided Canvas (decided 2026-11-06, not built):** guided fix-it steps (at /canvas/guided until stage 6) replace the Canvas form (choose what to fix, we write it, the user
  confirms; questions where we need facts; Fix a detail free; Advanced editor kept during the pilot), ONE merged score replaces CV strength and
  ATS score, every confirmed AI correction costs a credit, summary 100 words at most. Plan and stages: `docs/GUIDED_CANVAS_PLAN.md`;
  approved mock https://claude.ai/artifact/8VYV3dPXXZWJqYREFoikvH.
  Stage 8 (after the guided Canvas): store the CV as ONE extended JSON Resume (always current, loaded on login, Export JSON strips
  internal fields); until then `content` (Canvas shape) and `json_resume` (parser output) both exist.
- **Look: dark navy, always on** (approved mock https://claude.ai/artifact/RWqyTLqT9GiUYWsffFBxKc; values in `frontend/tailwind.config.js`,
  table in `docs/CVSmith_UI_Design_System.md`). CV preview, PDF and the landing CV samples stay white. Score colours (option B):
  neutral ring, bars by level (green 80+, amber 50-79, orange under 50), never blue; each bar shows its percentage.
  CV strength and ATS cards share one layout (ring + bars for areas to improve). "Free" and the price are the same pill.
- **Points are shown as what a fix adds ("+4"), never "7/11"** (mock https://claude.ai/artifact/GNceN9btWuTBEoEVKb1Ax9).
  **Canvas ATS panel starts closed on every visit**: one line "ATS score 72/100 · 4 issues to fix ⌄" with the PDF preview right
  below; opened it shows the ring, Fix all, a bar per group with its failing checks listed (like the Dashboard) with fix buttons,
  "Recommended first fix", Check again; it stays open while fix buttons are used.
- **CV strength** (`dashboard_service.py`): contact = name, email, phone, headline (5 each, 20); skills 10; the registration email
  stands in when the CV has none, a CV's own email is never replaced. Each incomplete area has `issues` (label, +points, advice,
  Canvas target); the Dashboard cards list them with "Go to ..." buttons (`/canvas?go=<section>` opens the Canvas at that section,
  focuses the first empty field). The Dashboard ATS list has the same buttons. "Recommended next step" = first issue of the biggest area.
- **ATS score details need credits** (balance above 0): the server withholds the checks and fix texts and sends a teaser
  (counts, first 7 words of the biggest fix, free date fix). The date fix stays free. Approved mock:
  https://claude.ai/artifact/F8Ty7fzUoMEzvmu7zDQW27. With credits the verb and filler checks show "Accept N suggested
  improvements" (suggestions written when the panel opens, charged on accept). Summary and headline keep the 💡.
- Outside-India preview and interest button: PARKED. Release metric "Pro conversion" is now "users who buy anything" (>10%).
- **ATS verb check (A6, A10):** a bullet that opens with a short label ("Nissan Dealer Portal: Delivered ...") is judged by the verb
  after the label (`opening_word` in `ats/text.py`). Verbs `setup` (also "Set up" as two words) and `progressed` were added by the user
  on 2026-11-05; the list is in `ats/lists.py`, `docs/ATS_RULES.md` and house-style rule 15 (skill and backend copy, test-synced).
- **Suggestions meet the ATS checks** (`suggestion_quality.py`, `write_checked` in `suggestion_service.py`; contract "Suggestions meet the
  ATS checks"): the writer is told the verb limits (no verb opens more than four bullets in the whole CV) and which bullets are
  under 15 or over 30 words; a bullet over 30 words may be split in two, nothing else adds bullets; a rewrite is asked again when
  under 80% of its bullets are in range, and not offered if worse than the text. A suggestion written before the server started is
  not reused. Real-API results: CV 1: 65 to 77; CV 2 (Thirumalairam, client-name bullets): 67 to 90. Short bullets cannot be
  lengthened without inventing facts: the Canvas says which jobs need the user's own words.
- **Canvas Writing checks in two boxes** (mock https://claude.ai/artifact/7rWw8gNLBNGvAthmMXobSJ): "Our suggestions fix these" with ONE
  "Accept N suggested improvements" button (suggestions rewrite whole descriptions, so verb, filler and length are fixed together; one
  credit per description), and "Needs you" (everything else, one "Go to work experience" button, jobs named for bullet length). After
  accepting, checks still failing move to "Needs you". Check texts never say "our list". The suggestions reset when a CV is replaced.
- **The suggestions box only promises what would happen**: after writing, the Canvas calls `POST /api/ats/preview` (score of the saved CV
  with the suggested texts in; nothing saved or charged). Checks that would not improve go straight to "Needs you". Real API on CV 2:
  67 to 97, all five writing checks pass (filler "various" is now asked again). It is scored with the saved layout facts, so its figures
  are on the scale of the score shown (without them every point counted more: +30 instead of +18). The points shown per check are shared
  out (`utils/shareOut.ts`) so they add up to the total the score goes up by.
- **Suggestions are fast**: the writer sets the thinking effort (`SUGGESTION_EFFORT`, default `medium`; thinking was about 4,800 of 5,400
  output tokens per call, about 30 s) and the Canvas writes up to three descriptions at once: one CV went from about 130 s to 20 s, with
  the score after suggestions at 81 to 97 (default effort 90 to 97, AI output varies per run). Set `SUGGESTION_EFFORT=high` in `.env` to
  compare. A suggestion written before the server started is not reused.
- **"Before" score in the Canvas panel**: the upload's score ("Before your edits") until suggestions are accepted, then "Before the
  suggestions" = the score just before the latest accept (kept in the page; a reload goes back to the upload's score).
- **Client-name bullets**: "Client: Telstra, Australia - Led ..." is read past the label, the name and the dash (`opening_word`; the
  name check in `suggestion_guard.py` treats a spaced dash as a new part).
- **A suggestion never loses details** (`drops_details` in `suggestion_guard.py`): half or more of the numbers, a third or more of the
  names, or under 60% of a job/project description's length are refused; the AI is asked once more for the complete text; if it still
  loses details nothing is offered (unchanged, not charged). Born from a suggestion that kept only the first line of four bullets
  (not reproducible with the same text, so the cause is unknown).
- Parsing keeps the candidate's wording (`claude-sonnet-5-5`). Rules in `backend/app/services/cv_parser.py`: the summary is the
  profile paragraph only; a section of project items ("Key project experience", "Projects") becomes one project per item (name
  from the item's own words, text as written, nothing dropped); a career-wide section ("Service delivery leadership",
  "Specialities") becomes `customSections` (shown under Others with its own heading); when a CV has a detailed Work Experience block
  AND a "Positions held" list, the block sets the entries and dates, and the list is kept at the start of that employer's
  summary as "Positions held:" (dates as written, even if reversed). Tested on two real CVs only. Writing rules apply to 💡 only (`.claude/skills/cv-house-style`,
  copy in `backend/app/prompts/`, test-synced).
- Rule-based suggestions (`SUGGESTION_RULES_FIRST`, default off): mechanical fixes and an "already fine" gate for job and
  project descriptions run before the AI. Not yet compared with the AI's results.
- One CV per user, public by default. PDF/DOCX only; the uploaded file is deleted once parsed. Job spec text is never stored.
- Pilot: ≤25 testers in India, invited emails only (`INVITE_ONLY`), `deploy/docker-compose.prod.yml`, guide `docs/DEPLOY.md`.
- Events (`docs/FUNNEL.md`) hold no CV content. AI calls record token counts (numbers only) on `suggestion_requested`,
  `parsing_finished`, `alignment_run`; `source` is `ai`, `rules` or `cached`.

## Current state
- Backend: pytest all passing, flake8 clean; migrations up to 0012. Frontend: type-check clean, vitest 202/202, all re-run on
  `main` at 4a7108e (2026-11-05); #16 (docs) and #17 (verbs, backend only: pytest and flake8 pass) came after. CI was green on every merged PR (on the combined code where `main` had moved).
  Not checked in a browser by me; the user has seen most screens on the laptop.
- Parsing rules were checked against the real Claude API on two real CVs (two-column layouts); other layouts are untested.
- Google sign-in: consent screen in Testing, origin `http://localhost:5173` only. Privacy notice is a DRAFT with placeholders.
- Credits only come from `python -m app.cli users grant-credits <email> --suggestions 20 --exports 1 --alignments 1`
  (reset: `update users set suggestion_credits=0, export_tokens=0, alignment_tokens=0 ...`, see `docs/LOCAL_SETUP.md` 3.3).

## Done this session (2026-11-04 to 11-05)
- #3 (304db79): token counts in events; rule-based suggestions behind a setting.
- #4 (47fce78): pricing contract and Week 10 plan for Razorpay (docs only).
- #5 (f1765e6): credits and tokens (migration 0012, ledger, `GET /api/billing/balance`, `PAYMENT_REQUIRED`), charge on accept,
  ATS lock and teaser, Prices page, frontend switched from Pro to credits; fixed a timing race in the ATS score tests.
- #6 (eb7a92a): dark navy look (option B score colours), header chip with credits, exports and alignments, "Buy ..." button in the
  payment prompt that opens Prices with that card selected, Prices cards that highlight on hover, Dashboard cards (ring + bars,
  "Update CV" / "New CV"), "Free" tag, a fix so a locked ATS score never says "Every check passes", router v7 flags, setup guide.
- #7 (ab785fe): parsing: project sections become projects, career-wide sections become custom sections, summary = profile only
  (found with the user's own CV: 4,924-character summary, empty Projects). Summary 671 characters, 8 projects on that CV.
- #8 (03a54f9): parsing: a "Positions held" list no longer makes extra work entries or sets their dates (3 entries instead of 8).
- #9 (a6e6e24): CV strength says exactly what is missing; the phone number counts (contact 20, skills 10); registration email stands in.
- #10 (ef7af63): Dashboard ATS card lists the failing checks (with credits); "Recommended first fix".
- #11 (b2d9496): Canvas ATS panel starts closed (one line); points as "+N"; CV strength lists every issue with Go to buttons;
  Dashboard ATS list gets Go to buttons; `/canvas?go=<section>` deep link; cards are no longer one big link.
- #12 (95f10a1): the label-aware verb check, `setup` / `progressed`, and the suggestion guard above. Found with the user's
  own CV (all bullets written "Project (client): Led ..."): 13 of 15 bullets counted before the new verbs, all 15 after.
- #13 (656b984) `claude/suggestions-meet-the-checks`: found with two real CVs: suggestions split 15 bullets into 20, kept
  "Led" five times and lowered the score; then the Canvas said "No improvements to suggest" because a verb after "Client: X - " was read as
  a new name. Added `python -m app.cli cv bullets <email>` and `cv suggestions <email>` (numbers only, no CV text) to look at a user's CV.
- #14 (c84d117): found with the Thirumalairam CV: the box promised four fixes and two remained, its figures did not match the real change,
  "Looking for improvements" took about two minutes. Preview endpoint, filler ("various") asked again, slash-joined words, speed (above).
- #15 (4a7108e): the per-check points add up to the real gain (each was rounded up: 5.5 became 6); "Before the suggestions" score.
- #16 (c77b068): handoff update. #17 (d2defa3): `hosted` and `served` added to the action verbs (user approved), in `ats/lists.py`, house-style
  rule 15 (skill and backend copy), the rules-first table and `docs/ATS_RULES.md`.

## Next steps
1. Test the parsing rules on the other test CVs (Drive folder "CVSmith"), especially CVs with a "Projects" section, and say if a
   layout still splits badly. A fixture set of synthetic CVs (real ones cannot be committed) would make this repeatable.
2. User tests on the laptop: `git checkout main && git pull`, `docker compose restart`, grant credits, check the ATS panel in
   both states (no credits / credits), accept suggestions, the header chip, the Align prompt, the Canvas panel (closed on load),
   the Dashboard "Go to" buttons.
3. Razorpay (needs the user's account): orders, verify, webhook, `purchases`, receipt email, automatic refund; then the prompt
   button opens checkout directly. Needs GST decisions below.
4. If two-column CVs keep parsing badly, build a column-aware text extraction (or send the PDF itself to Claude); pypdf mixes
   the column order, which is why the parser rules needed extra wording. Remaining content issues on that CV (contact location,
   filler phrases, bullet length) are the user's to fix.
5. Compare rule-based and AI suggestions (`python -m evals.run_suggestions --repeats 2`) before turning the rules on.
6. Use the token events to cost a suggestion, a parse and an alignment; check the prices against it.
7. Terms, refund policy, final privacy notice, grievance contact; Razorpay business verification; domain; pilot go-live.
8. Phone layouts of the dashboard, Prices page, header chip and ATS panel.
9. Re-upload `cv-house-style.zip` to claude.ai: rule 15 now lists Progressed, Setup, Hosted and Served (a fresh zip was built from `SKILL.md`; the zip itself
   is never committed).
10. Verify on the laptop (not seen in a browser by me): the Writing two boxes, the preview figures against the real score change, the
    speed of "Looking for improvements" (about 20 s measured), the reset when a CV is replaced, "Before the suggestions".
11. Bullets that only the user can fix stay under "Needs you": short bullets cannot be lengthened without inventing facts, and an opener the
    verb list does not know (for example "Played" or "Onsite") is left as written. The user adds verbs to the list when they want them
    counted (`setup`, `progressed`, `hosted`, `served` so far).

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
