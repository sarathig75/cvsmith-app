# CVSmith handoff

Updated: 2026-11-07 · Last commit on main: 4fb4244 Merge pull request #28 (stage 8, one stored CV); stage 9 (PR for `claude/guided-details`) merges after it.
Pilot not deployed. Nobody can buy anything yet: Razorpay is not built.

## Product decisions (stable)
- `docs/API_CONTRACT.md` is binding: change the contract first, then the code. Pricing: "Pricing and payments, India launch".
- Login = one-time 6-digit email code + Google sign-in; no passwords in Release 1. Email: Resend over SMTP.
- Pricing (India first, INR, GST on top, `GST_RATE_PERCENT` has no default): PDF download and the score are free; 1 free suggestion a
  month (UTC); 20 credits Rs. 149 (no expiry); JSON export Rs. 199; job alignment Rs. 199. The Pro plan is retired.
- **A correction's credit is taken when the user accepts it** (free one first). Export and alignment tokens are taken before the work
  and given back if it fails.
- **Guided Canvas (plan `docs/GUIDED_CANVAS_PLAN.md`, stages 1 to 9 built):** `/canvas` is the guided screen; the form is the Advanced editor at
  `/canvas/advanced`. ONE score (`ats-framework-v3`: completeness, searchability, writing, hard skills, job fit); `cv_strength` is gone.
  Menu options: "Improve your job descriptions" (per job: the rewrite, then its leftover bullets one at a time, 1 credit each, or the user's own words free; `GET /api/suggestions/weak-bullets`), "Add what is missing" (questions: skills free, education free, then each empty role written from answers, 1 credit each),
  "Add the details only you know" (questions: contact, job title/employer, dates, one date style, numbers for bullets; free except numbers,
  1 credit per job description), "Rewrite your job descriptions", "Shorten/Write your summary" (summary at most 100 words), "Write your
  headline", and "Fix a detail" (free pick-from-a-list: contact, job title/employer/dates, degree/school, summary text). "Check spelling" (free, last: typos across the whole CV, one question each). Left-overs that questions cannot fix stay as "More to check in the Advanced editor"; "Standard section headings" is part of the skills/education questions (the template prints a section only when it has content).
- **Points are score points** (`utils/scorePoints.ts`, API contract "Score points"): a check's points scaled by 100 / points available; the menu never shows more than 100 - score. Typed answers get the browser underline and a free "Did you mean?" before saving (`POST /api/spelling/check`, `SpellGate.tsx`).
- **"Done" hides only `jobs` and `summary`** (conditions that can outlast a correction the writer cannot make). The other options come from the CV as it is now, so a stale Done kept in the tab can never hide them (found by the user, twice).
- **A second pass asks only about what is still open, in every multi-question guide** (`utils/rewritten.ts`, per CV, per tab): descriptions rewritten or found fine (a hash, so an edited one is asked again), bullets the user left without a number, words kept as typed. Questions driven by the CV itself (skills, education, roles, contact, dates, job titles) vanish when answered and come back when skipped. Found by the user: 4 of 7 rewrites applied, 3 skipped, all 7 offered again.
- **One frame for every question screen** (`StepFrame.tsx`): way back, "Question i of N" (hidden when only one), cost (Free or "1 credit,
  after you confirm"), progress bar, then the question, the main button and Skip. Steps are fixed when a session starts (`DetailsSession.tsx`).
  Writing from answers or from the user's numbers never refuses: names/numbers not in the answers, the numbers typed or the CV are shown as an
  alert (`missing_details`). Users without credits see the score, the issue names and "up to +N", never the details or fixes (`ats/lock.py`).
  Guide events go to `POST /api/events` (allowlist, no CV text; `docs/FUNNEL.md`). No "walk me through everything" item: the user picks the order.
- **One stored CV (stage 8, merged in #28, 4fb4244):** `cvs.resume` is the only copy, extended JSON Resume with
  CVSmith extras under `x-cvsmith` (`app/services/resume.py` is the only converter). The API still sends and takes the Canvas draft as
  `content` (a server-made view), so the screens did not change. The parser writes each finished part into `resume` (empty fields only);
  a save does not wipe parts the browser has not taken (`applied_parts`, sent, not stored). No raw parse copy and no stored "before"
  score: "+N since you started" is the score when the browser tab's session began (`sessionStorage`). Export JSON = the resume without
  `x-cvsmith`. Migration 0013 deletes every saved CV (test data, decided 2026-11-06): **do not repeat once real users exist**.
- Look: dark navy, always on (`frontend/tailwind.config.js`, `docs/CVSmith_UI_Design_System.md`). Points shown as "+4", never "7/11".
  Score bars: green 80+, amber 50 to 79, orange under 50. CV preview and PDF stay white.
- Suggestions meet the ATS checks (`suggestion_quality.py`, `write_checked`): verb limits, 15 to 30 word bullets, never lose details
  (`drops_details`), never lower the score (`lowered_checks`). A shortened summary is asked for at about 85 words (limit 100) with up to
  three tries; if it still cannot be shortened the guide says so. `SUGGESTION_EFFORT` and `PARSE_EFFORT` default `medium`.
- Parsing keeps the candidate's wording (`claude-sonnet-5-5`, rules in `cv_parser.py`); tested on a few real CVs only. House-style rules:
  `.claude/skills/cv-house-style` with a test-synced copy in `backend/app/prompts/` (rule 15 verbs, rule 17 summary at most 100 words).
- One CV per user, public by default. PDF and DOCX only (a legacy `.doc` is refused); the uploaded file is deleted once parsed.
- Pilot: at most 25 testers in India, invited emails only (`INVITE_ONLY`), `deploy/docker-compose.prod.yml`, guide `docs/DEPLOY.md`.
- Events hold no CV content. AI calls record token counts (numbers only).

## Current state
- Backend: 395 tests pass, flake8 clean; migrations up to 0013 (stage 8; it deleted all saved CVs). Real API: the add-numbers writer was run 3 times on a sample (figures in the named bullets only, no invented number).
- Frontend: type-check clean, vitest 207/207 (34 files), production build passes. CI green on #25 to #28.
- Phones: checked with Playwright screenshots at 375, 768 and 1280 px against mocked API data (no horizontal overflow; tap targets
  at least 44 px on touch; axe finds nothing on the guided Canvas, Dashboard, Prices, Settings, Align, Next and the landing page; Advanced editor
  has one moderate "landmark-unique" note). Not checked on a real phone.
- Open branches / PRs: stage 9 on `claude/guided-details` (PR opened 2026-11-07, merges when CI is green). Old merged `claude/*` branches can be deleted.
- Google sign-in: consent screen in Testing, origin `http://localhost:5173` only. Privacy notice is a DRAFT with placeholders.

## Done this session (2026-11-06 to 11-07)
- Guided Canvas stages 1 to 6, merged: #19 to #26 (last: 4213a44). Found by testing with the user's CVs: ring and preview disagreeing,
  "Done" not resetting, a rewrite lowering the score, stale second confirm screen, "Done" lost when leaving for the Advanced editor,
  a 294-word summary that could not be shortened (landed at 103 words twice).
- Stage 7 (#27, b48da0c): header on phones in two rows; score above the guide on phones; 44 px tap targets; accessible names that contain
  their visible text; focus moves to the new heading when the guide changes screen; a missing headline is offered once.
- Stage 8 (#28, 4fb4244): one stored CV (`cvs.resume`), one converter (`resume.py`), migration 0013, per-tab "before" score. Design agreed first.
- Stage 9 (`claude/guided-details`): "the details only you know" as a session (`POST /api/suggestions/add-facts`, contact/jobs/dates free);
  one frame for every question screen; "Add what is missing" split into separate questions. Mock and design approved by the user.

## Next steps
1. After the stage 9 merge the user keeps testing on the laptop (`git pull`, `docker compose up -d --build`). Run the other test CVs through
   `app.services.resume` (the stage 8 round trip was checked on one CV only).
2. Razorpay (needs the user's account): orders, verify, webhook, `purchases`, receipt email, automatic refund. GST decisions are open (below).
3. Parsing speed (per-job split of the experience part) was parked by the user; revisit.
4. Rebuild and re-upload `cv-house-style.zip` to claude.ai (rule 17 was added after the last zip; the zip is never committed).
5. Pilot go-live checklist: terms, refund policy, final privacy notice, grievance contact; Razorpay verification; domain. Before real users
   exist, any further format change needs a real conversion (stage 8 deleted the test data).
6. Optional: remove `www.rezi.ai` and `rezi.ai` from the cloud environment's allowed hosts.

## Open questions for the user
- GST (accountant): registration, GSTIN, invoice format, foreign buyers. Which domain? Operator name, contact email, law for the privacy notice.
- Retention: keep `purchases` rows without the user link for the tax period after an account is deleted (proposed).
- Teaser wording for users without credits: points per issue are not shown, only the total ("up to +N"); say if they should be.

## Setup notes
- Pull, then `docker compose restart` (migrations run on start); `docker compose up -d --build` after dependency changes. A new PC needs a
  root `.env` (git-ignored) with `ANTHROPIC_API_KEY` and `GOOGLE_OAUTH_CLIENT_ID`. Login codes: `docker compose logs backend`.
  Local problems: `local-troubleshoot` skill. Credits: `python -m app.cli users grant-credits <email> --suggestions 20 --exports 1 --alignments 1`.
- Cloud container: `cd backend && python3.11 -m venv .venv && .venv/bin/pip install -r requirements.txt`; frontend `npm install`. Tests fake
  Postgres, Redis, email, Chromium and Claude. Never commit or print keys. Test CVs are real people's: never commit them.
- PDF needs Chromium (`PDF_CHROMIUM_PATH`) and the frontend at `PDF_TEMPLATE_URL`.
