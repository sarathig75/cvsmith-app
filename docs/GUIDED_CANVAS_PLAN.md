# Guided Canvas: build plan

Status: plan and all decisions approved on 2026-11-06 (section 11); nothing is built yet. Nothing is built yet. Decisions below were made by the user in the session of 2026-11-05/06.
Mock (approved, version 2): https://claude.ai/artifact/8VYV3dPXXZWJqYREFoikvH
Rule of this repo: change `docs/API_CONTRACT.md` first, then the code. Each stage below is its own pull request.

## 1. What we are building

Today the Canvas is a form: every section is a field the user edits, with an ATS panel beside it. The new Canvas is a guided
fix-it flow. The user chooses what to improve, we write the correction, and the user confirms before anything changes. Where we
need facts we ask a few questions, write from the answers, and ask for confirmation again. The CV preview and one score update
after each confirmed step.

Decisions already made:

| # | Decision |
|---|---|
| 1 | Guided steps replace the form. The user chooses what to fix first (summary, job descriptions, missing details). |
| 2 | Suggestions become options to confirm. "Needs you" becomes questions we ask. Nothing is applied before the user confirms. |
| 3 | After upload the user lands in the guided Canvas (they already land in the Canvas today; the content changes). |
| 4 | **One score** replaces CV strength and the ATS score. The Dashboard stays; we revisit it once the Canvas is done. |
| 5 | **Every confirmed AI correction costs one credit**, including ones written from the user's answers. No free fixes for now (revisit after the pilot). The free monthly suggestion stays. |
| 6 | **Fix a detail**: correct something wrong (title, date, name, a text) one detail at a time. Free, no AI, because the mistake may be ours (parsing). |
| 7 | The **Advanced editor** (today's form) stays, as a small link, during the pilot. |
| 8 | The score changes whenever it really changes, including after Fix a detail. |
| 9 | **Professional summary: 100 words at most.** A check in the score (A) and a limit on what the AI writes (B). A counter warns in the Advanced editor; there is no hard block. |
| 10 | No chat agent in this redesign (separate decision about price and limits). |

## 2. What stays as it is

- Login, upload, parsing in three parts, `CvStatus` ("being read"), `ReplaceCvModal`, autosave, unsaved-draft recovery.
- Credits and tokens, the charge on accept, `PAYMENT_REQUIRED` and the payment prompt, the free suggestion per month.
- The suggestion engine: `suggestion_service.py` (`write_checked`, `SUGGESTION_EFFORT`), `suggestion_quality.py`, `suggestion_guard.py`.
- The preview (`POST /api/ats/preview`) and the score scale rule (a preview is scored with the saved layout).
- Job alignment (`/align`, Rs. 199): it keeps its own flow and feeds the Job fit area of the score.
- PDF download, JSON export, privacy toggle, the CV template and preview, Settings, Prices.
- The dark navy look; the CV sheet stays white.

## 3. The score

### 3.1 One score, four areas

The score is 0 to 100 and has four areas: **Completeness**, **Searchability**, **Writing**, **Job fit**. Job fit only appears
after a job alignment (it is Mode B today). The score is `earned / applicable maximum * 100`, so adding a check never breaks the
scale.

Proposal (the weights are a proposal; fix them in the contract only after scoring 5 real CVs, see stage 1):

| Area | Checks | Maximum |
|---|---|---|
| Searchability | A1 to A5, A11, A12 (as today) | 64 |
| Writing | A6 to A10 (as today) + **A13 Summary is concise (100 words or fewer)** | 36 + 4 |
| Completeness (new, replaces CV strength) | C1 Summary present, C2 At least 5 skills, C3 Education present, C4 Headline present | about 21 |

- Contact name, email and phone are already in A3, so they are not counted twice. The headline moves into Completeness.
- CV strength also gave points for projects and for certifications, languages and awards. **Decision D2:** I recommend they stop
  counting, because they are optional and push experienced users to add things they do not need. They stay available as options.
- Check texts keep the rule "never refer to our lists".

### 3.2 Where the old numbers go

- `cv_strength` (API field, `dashboard_service.py`, `StrengthAreas.tsx`, the Dashboard card) is kept, marked deprecated, until the
  Dashboard shows the one score (stage 6), then removed.
- Stored scores carry `framework`. The "before" score of an upload is recomputed from the stored parsed CV and the stored layout
  (the upload itself is deleted after parsing), so old and new numbers are never mixed.
- Pilot is not deployed, so no real user sees the number change; only the testers do.

### 3.3 Summary limit (decision 9)

- **A13** (Writing, fix kind `improve_wording`): over 100 words loses its points. Counted in words, the same way as bullets.
- Guided option **"Shorten your summary"**: the writer shortens, the user sees what was removed, confirms, 1 credit.
- **B**: the writer never returns a summary over 100 words (`suggestion_quality.problems` asks again, `worse` refuses a longer one).
  House-style rule added to the skill and the backend copy (they are kept equal by a test).
- Conflict to handle: rule "an existing summary keeps its claims, adds nothing" stays; shortening may drop claims, so the confirm
  screen lists what was left out.

## 4. The guided flow

### 4.1 Screens (as in the approved mock)

1. **Choose.** Options with the points each could add. Without the AI having run yet, the figure is "up to +N" (what the failing
   checks could add at most); the exact figure appears on the confirm screen (**Decision D6**).
2. **Confirm a rewrite.** Before and after, word counts, what changed, "Score if you apply: A to B" (from the preview endpoint),
   Apply (1 credit) or Skip.
3. **Needs you.** A few questions, then "Write it for me". Nothing is charged until the user confirms the result.
4. **Confirm from answers.** What we wrote and what would be added (for example skills), score change, Apply (1 credit).
5. **Fix a detail** (free) and the **Advanced editor** link in the footer.
6. **Done.** Score, what is left, Download PDF.

### 4.2 Options and where they come from

| Option | Source today | Needs |
|---|---|---|
| Rewrite job descriptions | checks A6 to A10 | `POST /api/suggestions` per job (exists) |
| Rewrite your summary | headline and summary suggestions | exists |
| Shorten your summary | A13 | writer rule (stage 2) |
| Add what is missing | A3, A5, A12, C1 to C4, an empty job description | **new**: question sets and write-from-answers (stage 5) |
| Fix a detail | none | no backend; the draft is edited and saved (stage 5) |

### 4.3 Write from the user's answers (new)

- A question set per kind of gap: empty job description (what you did, tools, numbers), skills, dates, contact, headline, education.
- `POST /api/suggestions/from-answers` (name to confirm in the contract): the same suggestion row and the same charge on accept,
  with an empty original text. The answers are not stored; only the resulting suggestion is, and it is deleted with the user like
  any suggestion.
- The prompt may use only what the answers say. A guard checks that every number and capitalised name in the result appears in
  the answers (the existing guards, `drops_details` and `unlisted_capitalised`, are reused in the opposite direction).
- Cost per correction is about the same as today's suggestion, about $0.02 (Rs. 2) at `medium` effort.

### 4.4 Users without credits

Everyone sees the score and the options. Choosing an option that needs the AI shows the existing payment prompt, because writing
requires a credit or the free monthly one (the `can_write_suggestion` rule is unchanged). The teaser and the free date fix are
retired with decision 5 (**Decision D5**: date-format correction becomes a normal one-credit correction).

### 4.5 Speed

A rewrite takes about 10 to 20 seconds. The screen shows progress and the other options stay usable. **Decision D7:** the top
option is written in the background once the CV has been read (cost about Rs. 2 per upload, no charge to the user); the others are
written when chosen.

## 5. Journey and navigation

- Upload on the landing page, login, `/canvas` (already so). The guided Canvas waits for the three parts to be read (`CvStatus`),
  then shows the options.
- `/canvas?go=<section>` links (Dashboard "Go to" buttons, Align result) map to the matching option or Fix a detail row.
- The Advanced editor is `/canvas/advanced`; both screens share one draft, one autosave and one download.
- Dashboard: unchanged in stage 1 to 5, then shows the one score and "Continue improving" into the guided Canvas.
- Phones: the score stacks above the guide (as in the mock).

## 6. Stages (one pull request each, in this order)

| Stage | What | Size | Why this order |
|---|---|---|---|
| 0 | This plan and the contract text in `docs/API_CONTRACT.md` | S | Contract first |
| 1 | **Merged score** (framework v3; BUILT 2026-11-06, see `docs/API_CONTRACT.md`): completeness checks, `completeness` group, `before` recomputed, tests, v2 against v3 on 5 real CVs | M | Everything else shows this number |
| 2 | **Summary limit** (BUILT 2026-11-06) (A13, writer rule, quality guard, house-style rule, "Shorten your summary" works in today's Canvas) | S | Valuable alone, no UI change |
| 3 | **Refactor the Canvas** (BUILT 2026-11-06: `useCvDraft`, `/canvas/advanced`) into a shared draft hook; add `/canvas/advanced`; no visible change | M | Lets the guided screen reuse draft, autosave, download |
| 4 | **Guided shell** at `/canvas/guided` (BUILT 2026-11-06): options, confirm screens for job descriptions, summary and shorten; score ring; live preview | L | Uses existing suggestion and preview APIs |
| 5 | **Needs you and Fix a detail** (BUILT 2026-11-06: questions for empty roles, free skills and education, one combined "Add what is missing" flow as in the mock; Fix a detail for contact, titles, employers, dates, degrees, schools and summary text; the no-invention check alerts instead of refusing): question sets, from-answers endpoint and guard, detail list, events | L | The only new AI function |
| 6 | **Journey and Dashboard** (BUILT 2026-11-06: `/canvas` is guided, Dashboard has one score card, `cv_strength` and the old panels removed, teaser shows issue names): guided becomes the default, Dashboard shows one score, deep links, retire `cv_strength`, the teaser, the old Writing boxes | M | Switch after the pilot has seen it |
| 7 | Phone layouts, accessibility, handoff, pilot feedback fixes | M | Last |

| 8 | **Store the CV as one extended JSON Resume** (BUILT 2026-11-06; design and deviations in section 6a): see section 6a | L | A wide change to the data format; the guided screens must not change with it |

Sizes are relative (S under a day of work, M a few days, L about a week); they are my estimate, not measured.

Each stage ends with: backend pytest and flake8, frontend type-check and vitest, a real-API run on at least two test CVs (never
committed), the contract updated, the handoff updated, and CI green before merge.

### 6a. Stage 8: one stored format (extended JSON Resume)

Decided with the user on 2026-11-06 (option A: after the guided Canvas, not before; the export strips internal fields).

Idea: the CV is saved as one JSON in an extended JSON Resume format, always current; the Canvas loads it on login; Export JSON
hands it over. Today there are two: `content` (the Canvas shape, edited by the user) and `json_resume` (the parser output, never
edited), and the export converts `content` when it is downloaded (`export_service.to_json_resume`).

What the stage has to settle and build:
- **The format.** JSON Resume plus extension fields under one namespace (for example `x-cvsmith`): entry ids (suggestions and
  the guided flow point at an entry by id), the parsed parts already merged (`applied_parts`), the "current role" and year-only
  flags, the kinds of "Others" items, and a `version` number (decided 2026-11-06: kept) so the code knows which format a saved CV is in and can convert it on read.
- **A lossless mapping**, tested both ways with round-trip tests, between the text the user edits (a job description is one block
  with "•" lines) and JSON Resume's summary plus `highlights`; skills (`{name, keywords}`); education (`institution`, `studyType`);
  custom sections. Text and bullets must not change a little at each save.
- **The raw parse stays** as an untouched snapshot (`json_resume` today): the "before" score is worked out from it, and edits must
  not change it.
- **Readers to update** (they read the Canvas shape today): `ats/facts.py`, `dashboard_service.py`, the score and preview
  endpoints, `export_service.py`, the PDF template (`print.tsx`), `cv_facts` for suggestions, the evaluation runner, and the tests'
  fixtures. The conversion between the stored JSON and the draft lives in `useCvDraft` (stage 3) so the screens do not change.
- **A one-time migration** of every saved `content` to the new format, with the old column kept until the migration is checked.
- **Export JSON strips the internal fields** (ids, flags, `x-cvsmith`): the file a user downloads is plain JSON Resume. Not yet
  checked: whether the official JSON Resume schema allows extra keys everywhere; the export removes ours either way.
- Contract first (`docs/API_CONTRACT.md`), then code, with a real-CV round trip on the test CVs.

#### Design for approval (2026-11-06, replaces the loose ends above)

Decisions from the user: the parsed result becomes the working CV **on the server, as each part finishes**; the stored CV is **one
JSON Resume with an `x-cvsmith` extension**; **no data migration**: the app is in test, every saved CV is test data and is dropped.

**Storage (`cvs` table): one stored copy**
- `resume` (new, JSON): the working CV, extended JSON Resume, `x-cvsmith.version = 1`. The only copy the screens, the score, the
  PDF, suggestions, Align and Export read. Replaces `content`, `applied_parts` and `content_updated_at` (now `resume_updated_at`).
- **No raw parse copy.** `json_resume` and `ats_before` are dropped (decided 2026-11-06). Each parsed part is converted and written
  into `resume` as it finishes. The "before" score is not taken from the uploaded file: it is the score when the browser session
  began (below). Cost: the original parse can no longer be re-read to debug a parsing complaint; acceptable while in test.
- `ats_layout_after` stays (the layout facts of the generated PDF, keyed by a hash of the content).
- Migration 0013 adds `resume`, drops `content`, `applied_parts`, `json_resume`, `ats_before`, and deletes every row of `cvs` (test
  data, no data migration, decided 2026-11-06). **Before the pilot has real users this must not be repeated**: after that, every
  format change needs a real conversion.

**"Before" and "after" scores = per browser session (decided 2026-11-06)**
- Before = the score when the session began; after = the current score. When a new session starts, the current score is the new
  before. A session lasts until the browser tab is closed: the before score is kept in `sessionStorage` per CV, so leaving for the
  Advanced editor and coming back keeps it. A new CV (upload) starts it again.
- `GET /api/ats` returns only the current score (`after`); `before` is removed from the contract. The guided screen's "+N since you
  started" reads the stored before.

**One conversion, on the server (`app/services/resume.py`, new)**
- `parse_to_resume(fragment)`: parser output to working-CV sections: dates kept only as `YYYY-MM` or `YYYY` (never invent a month),
  summary + `highlights` joined into one description block, skills flattened (a group's keywords become the skills), `studyType` +
  `area` joined as the degree, entry ids created here (uuid), "Others" mapped by kind. This is the Python port of the browser's
  `resumeToDraft.ts`; the browser copy is deleted.
- Each finished part is written into `resume` only for sections the user has not edited. `x-cvsmith.edited` is not a version: it is
  a field inside the working CV listing the sections the user has saved a change to (it replaces `applied_parts` and the merge in
  `mergeParsedIntoDraft`).
- `ats/facts.content_from_resume` (a second, partial copy of the conversion) is deleted. One reader: `facts.from_resume(resume)`.

**Shape of `resume` (what is stored)**
| Canvas draft | JSON Resume | extension |
|---|---|---|
| name, headline, email, phone, portfolio | `basics.name, label, email, phone, url` | |
| location (one text) | `basics.location.address` | |
| LinkedIn | `basics.profiles[network=LinkedIn].url` | |
| summary | `basics.summary` | |
| job: title, company, dates | `work[].position, name, startDate, endDate` | `x-cvsmith.id`, `current` (true: no end date) |
| job description (text with "•" lines) | `work[].summary` (lines without a bullet) + `highlights` (bullet lines) | |
| project | `projects[].name, url, startDate, endDate, description, highlights` | `id` |
| education | `education[].institution, studyType, score, startDate, endDate` | `id` |
| skills | `skills[].name` (one per skill) | |
| certifications | `certificates[].name, issuer, date` | `id` |
| languages, awards, volunteer, interests | the matching JSON Resume sections | `id` |
| custom sections and other items | `x-cvsmith.customSections[]` | |
The "years only" flag is no longer stored: a date written as `YYYY` is year-only.

**API change (contract first)**: `GET /api/cv` returns `resume` (and the parsing fields) and no longer `json_resume` or `content`;
`PATCH /api/cv` takes `{resume}` and marks the sections that changed as edited. `GET /api/cv/export` strips `x-cvsmith` and the
ids and returns plain JSON Resume. Everything that read `cv.content` now reads `cv.resume` through one reader.

**Browser**: `useCvDraft` keeps the draft shape for the screens and adds a thin pure adapter, `resume <-> draft` (description text to
`summary` + `highlights` and back). Round-trip tests: text and bullets must come back byte for byte. The screens do not change.

**Order of work (one PR)**: contract text; `resume.py` with round-trip and parse tests on synthetic CVs; migration 0013; readers
(`ats/facts.py`, scoring and preview, `dashboard`, suggestions `cv_facts`, alignment, export, PDF route, CLI, evals); browser
adapter and the session-kept before score; delete `resumeToDraft.ts`, `content_from_resume`, `applied_parts`, `ats_before`; real-API run on the test CVs (never committed); handoff.

## 7. Retired by the end

- `cv_strength` field and `StrengthAreas`, the Dashboard CV strength card, `NextPage` strength references.
- The teaser (`ats/lock.py` free fix and teaser), `AtsTeaser.tsx`, the collapsed ATS panel on the Canvas, `WritingChecks.tsx`
  (replaced by the options), `useSuggestedImprovements` (replaced by per-option suggestions).
- The form stays only in the Advanced editor until the pilot says it can go.

## 8. Tests

- About 90 tests in the Canvas folder are for the form and the ATS panel. Those that cover the form move to the Advanced
  editor; the panel tests are replaced by tests of the options, confirm and question screens.
- New: score v3 per check and per area, A13, from-answers guard (an invented number or name is refused), a guided flow test per
  screen with the mocked HTTP layer, Fix a detail changes the score when it should.
- Real CVs (the test CVs are real people's and are never committed): the three used so far plus two new layouts.

## 9. Events (no CV content, as in `docs/FUNNEL.md`)

`guide_option_chosen` (which option), `guide_correction_applied` (option, source `ai` or `answers`, credit used), `guide_correction_skipped`,
`detail_fixed` (which field kind, no value), `advanced_editor_opened`, `summary_shortened`. Token counts on the AI events as today.

## 10. Risks

| Risk | Mitigation |
|---|---|
| Parsing mistakes cannot be corrected without a field | Fix a detail (free) and the Advanced editor |
| 10 to 20 s waits feel slow | Progress, background write of the top option, `SUGGESTION_EFFORT=medium` |
| The AI invents facts when writing from answers | Prompt allows only the answers; guard refuses numbers and names not in them; the user confirms |
| Score numbers change for testers | Stage 1 compares v2 and v3 on real CVs first; the pilot is not live yet |
| Largest page in the app is rewritten | Shared hook first (stage 3), guided screen on its own route (stage 4), old form kept |
| Users without credits see little | Score and options are visible; the payment prompt appears on the first AI step |

## 11. Decisions before stage 1

Approved by the user on 2026-11-06. (There is no D4: it was folded into decision 5 of section 1.)

| # | Question | Decision |
|---|---|---|
| D1 | Score weights (section 3.1) | **Approved**: use the proposal, then check on 5 real CVs in stage 1 |
| D2 | Do projects and certifications still count? | **Approved**: no, they stay optional options |
| D3 | How the guided screen is reached while stages 4 and 5 are unfinished | **Approved: a separate route** (`/canvas/guided`); the old `/canvas` stays the default until stage 6 swaps them |
| D5 | Date-format fix becomes a normal credit fix | **Approved** |
| D6 | "Up to +N" before choosing, exact on the confirm screen | **Approved** |
| D7 | Write the top option in the background after parsing | **Approved** |
| D8 | Event names (section 9) | **Approved** |

D3 was chosen over an environment flag (`VITE_GUIDED_CANVAS`, needs a restart to change) and a hard switch (`/canvas` guided as
soon as stage 4 merges, a half-built app until stage 6). With the separate route nothing needs configuring: the user opens
`/canvas/guided` to try it, and the Advanced editor is `/canvas/advanced` (section 5). At stage 6 `/canvas` becomes the guided
screen and the old form stays only at `/canvas/advanced`.

## 12. Not in scope

Chat agent, job search, auto-apply, templates, the mobile app, cover letters, payments (Razorpay is still its own track), the
Dashboard redesign (revisited after stage 6).

#### What was built for stage 8 (differences from the design above)

- The API keeps the **Canvas draft** as `content` (a view of the stored resume, converted on the server), so the screens, the
  autosave and the tests did not change, and there is **one conversion, in Python** (`app/services/resume.py`). The browser
  adapter proposed above was not needed; `resumeToDraft.ts` was deleted and only the "fill what is empty" merge stayed (`mergeParsed.ts`).
- Not editing what the user changed is done by `applied_parts` (sent with each save, not stored) instead of an `x-cvsmith.edited` list:
  a section whose part is pending, or finished but not yet taken by the browser, is not wiped by an empty value from the browser.
- The "years only" flag and every other draft key are kept per entry under `x-cvsmith`, so a draft comes back exactly as saved.
- Migration 0013 deletes all saved CVs (test data). Real-API check: one real CV parsed, stored, read back and exported with the
  stored copy and the draft identical after a round trip (the other test CVs were not at hand in this session).

### Stage 9: the details only you know (BUILT 2026-11-06)

"Other details only you know" is no longer a link to the Advanced editor: it is a session of short questions (mock approved by the
user): contact details, job title and employer, dates (including one date style for all) and numbers for bullets. Everything is free
except adding numbers: the AI puts the user's own figures into the named bullets (`POST /api/suggestions/add-facts`), 1 credit per
job description, charged when the user applies the result. Decisions taken on the user's go-ahead without a separate answer: both
date options are offered; at most 5 bullets per job are asked; free steps first, numbers last. Real API: three runs on one sample
put the figures into the named bullets only, left the third bullet word for word and invented no number. The Advanced editor stays
as a link for what questions cannot fix (for example the standard headings).

#### One frame for every guided screen (decided with the user, 2026-11-06)

Every guided screen has the same top: the way back, "Question i of N" (hidden when there is only one), the cost (Free, or "1 credit,
after you confirm") and a progress bar; then the question, its form, the main button and Skip (`StepFrame.tsx`). This covers
"Add what is missing", "the details only you know", rewriting job descriptions, writing or shortening the summary and writing the
headline. "Add what is missing" is now a run of separate questions, as the user chose over the single combined screen approved
earlier: skills (free), education (free), then each empty role written from answers (1 credit each, after the confirm); skills
and education are no longer part of one confirm with the role. Fix a detail keeps its own pick-from-a-list layout. There is no
"walk me through everything" item: the user keeps choosing from the menu.
