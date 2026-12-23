# CVSmith API Contract (Week 1-2: Auth + CV upload stub)

Base URL: `http://localhost:8000`. All routes prefixed `/api`. JSON in/out unless noted.
Auth: `Authorization: Bearer <access_token>` on protected routes.

## Error format (all non-2xx)
```json
{ "error": { "code": "EMAIL_EXISTS", "message": "Human readable" } }
```
Codes: `VALIDATION_ERROR` (422), `EMAIL_EXISTS` (409), `INVALID_CREDENTIALS` (401), `UNAUTHORIZED` (401),
`INVALID_TOKEN` (400), `INVALID_CODE` (400), `RATE_LIMITED` (429), `EMAIL_FAILED` (503), `NOT_INVITED` (403), `UNSUPPORTED_FILE_TYPE` (415), `FILE_TOO_LARGE` (413), `NOT_FOUND` (404),
`GOOGLE_AUTH_FAILED` (401), `PAYMENT_REQUIRED` (402), `SUGGESTION_FAILED` (503), `PDF_FAILED` (503), `SERVER_ERROR` (500).

## Pricing and payments, India launch (DRAFT 2026-11-04, replaces every "Pro" rule below)

Status: agreed with the user on 2026-11-04. **Built (branch `claude/credits-balance`):** balance, spending rules
(charge on accept, bought exports and alignments, give-back on failure), `PAYMENT_REQUIRED`, the admin command and the
frontend. **Not built yet:** Razorpay (orders, verify, webhook, `purchases`), GST. The ATS lock and teaser are built. Until
payment exists, credits are added with `python -m app.cli users grant-credits`. The Pro plan ($9.99/month) is retired
(the `users.plan` column stays, unused); any "Pro" text left below is superseded by this section.

### What is sold (INR, prices exclude GST)

| Item | Price | What one purchase gives |
|---|---|---|
| PDF download | free | Unlimited |
| Suggestions | Rs. 149 | 20 credits with no expiry date. A credit is used by a *changed* suggestion only; "Improve all" uses one per field it changes. Everyone also gets **1 free suggestion per calendar month (UTC)**, used before any credit. |
| JSON export | Rs. 199 | 1 export |
| Align CV to job | Rs. 199 | 1 alignment run |
| ATS score: ring, score, group bars | free | Always |
| ATS score: details (see below) | with credits | Visible while the suggestion-credit balance is above 0; nothing is spent by looking |

- GST is added on top at checkout. **The rate is configuration, not code** (agreed 2026-11-04, because Indian GST
  rates change): setting `GST_RATE_PERCENT`, with no default; creating an order fails with a clear error until it is
  set. A change applies to new orders only: each `purchases` row stores the `gst_rate_percent` and `gst_paise` it was
  charged, so old receipts never change. Whether a GST invoice is needed is for the accountant. The price shown first says "+ GST".
- India only for now: amounts are in paise (INR). What users outside India see is **open** (see below).

### Balance

```ts
Balance = { suggestion_credits: number,        // bought, no expiry date
            free_suggestion_left: number,      // 0 or 1 this month
            resets_at: string,                 // start of next calendar month, UTC (free suggestion)
            export_tokens: number,             // bought JSON exports not yet used
            alignment_tokens: number,          // bought alignment runs not yet used
            details_unlocked: boolean }        // suggestion_credits > 0
```

Replaces `Quota`. Stored as counters on the user plus an append-only `credit_ledger` (user_id, kind, delta,
reason, purchase_id, created_at), so every change can be explained.

### Spending rules

- **Suggestion (clarified 2026-11-04):** the suggestion is written first and **the credit is taken when the user
  accepts it**, not when it is written: the monthly free one first, then one credit per accepted field. A
  declined suggestion, a failed AI call and "no change needed" cost nothing. Writing is checked before the AI
  call (402 `PAYMENT_REQUIRED` with `item: "suggestion"` when the free one and the credits are all gone), and
  accepting is checked again. Accepting is the existing `PATCH /api/suggestions/{id}` with `accepted`; it takes
  the credit once (accepting twice is a no-op). Two simultaneous accepts can overspend by one (accepted, as today).
  The AI cost of a suggestion that is declined or never accepted is ours; to bound it, a suggestion for the same
  field text is written once and reused while the text is unchanged. (**Open:** does the single 💡 button follow
  the same charge-on-accept rule? Written here for the panel; the 💡 flow also shows the result before the user
  decides, so the same rule would fit.)
- **Alignment and JSON export:** one token is taken atomically (`UPDATE ... WHERE tokens > 0`) before the work and
  **given back if it fails** (503 `ALIGNMENT_FAILED`, `PDF_FAILED`, a server error). So a failed run is never paid for.
- **Improve all / "Accept N suggested improvements"** offers only as many fields as the balance covers (free
  suggestion first, then credits) and says so in its confirm step.
- A purchase is granted only after the payment is confirmed by Razorpay's webhook, never by the browser.

### Razorpay flow (one-time payments; no subscriptions)

1. `POST /api/billing/orders` `{ item: "suggestions_20" | "json_export" | "alignment_run" }` creates a Razorpay
   order for price + GST and a `purchases` row (`created`). Returns `{ order_id, key_id, amount, currency, gst }`
   for Razorpay Checkout.
2. The browser opens Checkout (UPI, cards, netbanking) and gets `payment_id` and `signature`.
3. `POST /api/billing/verify` `{ order_id, payment_id, signature }` checks the signature on the server and returns
   the new `Balance`. This is for speed only.
4. `POST /api/billing/webhook` (no login; verified with Razorpay's webhook signature) is the source of truth:
   on payment captured it marks the purchase `paid` and grants the item **once** (idempotent on `payment_id`,
   so verify and webhook can both arrive); on payment failed it marks it `failed`. Event names and the
   signature check are confirmed against Razorpay's documentation when this is built.
5. `GET /api/billing/balance` → `Balance`. `GET /api/billing/purchases` → the user's purchases (item, amount, GST,
   status, date) for a receipt list.

Table `purchases` (id, user_id, item, amount_paise, gst_rate_percent, gst_paise, razorpay_order_id, razorpay_payment_id,
status `created|paid|failed|refunded`, created_at, paid_at); kept when the user is deleted only as far as tax
law requires (**open**: anonymised retention vs deletion).

### Canvas and Dashboard screens (approved 2026-11-05; mock https://claude.ai/artifact/GNceN9btWuTBEoEVKb1Ax9)

- **Canvas ATS panel** starts closed on every visit: one line "ATS score 72/100 · 4 issues to fix" and a down arrow (the
  whole line is the button; no ring, no "Show details"). The PDF preview sits right below it. Opened (arrow up) it
  shows the ring, "Before your edits", "Fix all", then the Dashboard layout: a bar per group with its failing checks
  listed under it (the points each adds as "+4", what to change, and its fix button), "Recommended first fix" and
  "Check again". It stays open while the fix buttons are used. Without credits the open panel shows the teaser and
  the free date fix instead of the list.
- **Points format:** a failing check or a CV strength issue shows the points it adds ("+4"), never "7/11".
- **Dashboard** cards for CV strength and ATS format score list every issue in the same style, each with a "Go to ..."
  button (`/canvas?go=<section>`): the Canvas opens at that section, focuses its first empty field and drops the
  query. The card title still links to the Canvas. For ATS checks the button goes to contact details
  (`go_contact`) or work experience (`go_experience`, `go_sections`, `improve_wording`, `dates_format`); a check with
  no fix_kind has no button.

### ATS score for users without credits

The score and the group bars stay free for everyone. The server (not only the screen) withholds the rest while
`details_unlocked` is false:

- `AtsScore.checks` is returned empty and `first_fix` null, with `details_locked: true` and a `teaser`; the server
  sends only what the teaser shows (below), so the masked words are never in the response. Applied to `GET
  /api/dashboard` and `GET /api/ats` when the user has no suggestion credit; alignment results are never locked.
- **Teaser** (mock approved in comments 2026-11-04: https://claude.ai/artifact/F8Ty7fzUoMEzvmu7zDQW27):
  - the group bars as usual, each with its issue count;
  - "N issues found. Fixing them can add up to +X points." (numbers only);
  - the biggest fix: its group, its points and **the first few words** of its text ("Start 3 of your bullets with a
    strong"), then a masked remainder. The response carries `teaser: { issues, points, group, fix_points,
    fix_preview }`; `fix_preview` is the first words only (about 7), and the mask is drawn by the screen with
    placeholder text, so reading the page source shows nothing more;
  - a line saying the rest of this fix and the other issues are shown while the user has credits;
  - the button "Get 20 credits · Rs. 149 + GST", and under it: "Use the credits for AI suggestions to improve your
    CV. Credits have no expiry date.";
  - the free sample fix (next point).
- **Free sample fix (agreed 2026-11-04):** the automatic date fix, shown as "Free fix" with this wording: "Your CV
  mixes date formats, for example 'Mar 2021' in one job and '2019' in another. Using the same format everywhere
  raises your score. This fix shows the year only on every date." Button "Show years only on every date", with
  Undo. "Fix all" for it stays free. Every other fix button is part of the details and is hidden while locked.
- **With credits** (balance above 0): the full list as in "ATS score panel" below, expanded for the weakest group,
  with no line explaining the unlock rule. Every check ends in an action:
  - A6 (verbs) and A8 (filler) show "Accept N suggested improvements" instead of "Improve all" when not every issue
    can be fixed automatically. **Agreed 2026-11-04:** the suggestions are written when the panel opens (N = fields
    with a ready suggestion that differs from the text); the **credit is taken when the user accepts**, one per
    accepted field. One click covers a bullet that has both problems, so it is asked about once. The button does
    not show its cost;
  - A7 (numbers) shows "Go to experience", because only the user knows the number;
  - the filler text reads: "2 bullets start with 'Responsible for'. Saying what you did instead reads stronger."
- Alignment results are always shown in full: the user bought that run.

### Errors and events

- New code `PAYMENT_REQUIRED` (402) with `{ item }` replaces `QUOTA_EXCEEDED` and `PRO_REQUIRED`.
- Funnel events (numbers only): `checkout_started` `{item}`, `purchase_completed` `{item}`, `purchase_failed`
  `{item}`, `purchase_refunded` `{item}`. `upgrade_prompt_shown` becomes `payment_prompt_shown` `{item}`.
- Admin command `python -m app.cli users grant-credits <email> --suggestions N --exports N --alignments N`
  replaces `users set-plan` for testing.

### Money refunds (agreed 2026-11-04)

- **Automatic:** if Razorpay has captured a payment but CVSmith cannot grant the item (the grant fails, a duplicate
  payment, the order no longer exists), the server refunds that payment through Razorpay's refund API with no human
  step, marks the purchase `refunded` and records `purchase_refunded`.
- **On request:** unused credits, an unused export or an unused alignment run are refunded on request within 7
  days of purchase (the 7 days is a business choice, not a legal requirement). Nothing spent is refunded. A refund
  reported by Razorpay for any reason reverses the unused items; items already spent are not clawed back.
- The refund policy page states this.

### Outside India (PARKED 2026-11-04)

The preview of paid features and the "Tell me when it is available" button (`POST /api/interest`, table `interest`,
event `interest_registered`) are **parked**: not built, nothing depends on them. Until then the product is for
India (INR); Razorpay's international cards would have to be switched on first. When this is picked up, the open
points are how a user is known to be outside India (request country with a "Not in India?" link, or ask once).

### Open

1. **Does the single 💡 button also charge on accept?** See "Spending rules" (suggested: yes, same rule).
2. **GST** (accountant): registration, GSTIN, invoice format, and what applies to a foreign buyer. The rate itself
   is configuration (see above).
3. **Retention and customer-identifiable data.** A `purchases` row holds: the item, `amount_paise`, `gst_paise`,
   `gst_rate_percent`, status, dates, and Razorpay's `order_id` and `payment_id`. It holds **no** name, email,
   phone, card or UPI details, and no CV text. While the account exists it is tied to the user by `user_id`. When the
   account is deleted `user_id` is set to null and the row is kept for the tax period (GST law, CGST Act section
   36: 72 months from the annual return due date; not legal advice). Honest limit: the Razorpay ids can still be
   matched to the payer by Razorpay, so the row is pseudonymous, not anonymous. The invoice receipt email is not
   stored. The DPDP Rules 2025 (retention and erasure parts apply from about 2027-05-13) ask for personal data and
   logs to be kept at least one year, then erased unless another law needs them longer. Add the retention line
   to the privacy notice; confirm with a lawyer.
4. **Razorpay account** (the user will say when ready) and the launch pages below.

Settled: the release metric "Pro conversion >10%" becomes "users who buy anything", threshold kept at 10%.

### GST invoices (to decide with the accountant)

Whether a GST invoice must be issued per payment, its format and the GSTIN to use are not decided. The GST
portal's data-pull APIs, as far as could be found, read taxpayer data (returns) through GST Suvidha Providers;
they were not seen to issue invoices, and the page itself could not be read from the cloud container. So an
integration is **not** planned for Release 1: the receipt email and the `purchases` list carry the invoice
details, and the accountant files GST by hand or with his own tool.

### Pages and accounts needed before launch (added to Week 10)

Terms of use, refund and cancellation policy, privacy notice (final), contact/grievance details, and the Razorpay
business verification. Razorpay's own requirements for these pages have not been checked.

## Types
```ts
User   = { id: string, email: string, email_verified: boolean, plan: "free" | "pro", created_at: string }
Token  = { access_token: string, token_type: "bearer", user: User }
CV     = { id: string, title: string, privacy: "private"|"public",
           parsing_status: "not_uploaded"|"pending"|"in_progress"|"complete"|"failed",
           parsing_error: string | null,   // user-facing message when parsing_status is "failed"
           parsing_parts: { contact: PartStatus, basics: PartStatus, experience: PartStatus, extras: PartStatus },
           content: object | null,         // the working CV as the Canvas draft (a view of the stored JSON Resume, see
                                           // "One stored CV"); grows as parts complete; null before the first part or save
           content_updated_at: string | null,
           created_at: string }
ParsePart  = "basics" | "experience" | "extras"
CVSave     = { content: object,            // the canvas draft as the frontend keeps it
               applied_parts?: ParsePart[], // the parsed parts the browser has taken so far (a save does not wipe the
                                           // sections of parts it has not seen yet); not stored
               edited?: boolean }          // true if the change includes a user edit (not only parsed data)
PartStatus = "pending" | "complete" | "failed"
SuggestionField = "summary" | "experience" | "projects" | "headline"
Suggestion = { id: string, field: SuggestionField, entry_id: string | null,  // entry_id: the canvas entry (job/project)
               original: string, suggested: string,
               changed: boolean,                    // false: the text already follows the house style
               status: "pending" | "accepted" | "declined" | "unchanged", created_at: string }
SuggestionRequest = { field: SuggestionField, entry_id?: string, text: string,   // text: the field as it is now
                      context?: { title?: string, company?: string } }          // helps for job/project descriptions
// Quota was replaced by Balance (see "Pricing and payments").
// Parts of the parsed CV each status covers (the parser's JSON Resume fragments are written into the working CV):
//   contact    -> basics.email, basics.phone, basics.profiles (LinkedIn) found by pattern in the text,
//                 without AI, within about a second; overwritten by basics when that arrives.
//                 "complete" even if nothing was found (e.g. a scanned PDF). Absent on CVs parsed before it existed.
//   basics     -> basics (name, label, email, phone, url, location, profiles; not summary)
//   experience -> basics.summary, work, education
//   extras     -> skills, certificates, projects, languages, awards, volunteer, interests
```

## Endpoints
| Method | Path | Auth | Body | Success |
|---|---|---|---|---|
| GET | /api/health | no | - | 200 `{status:"ok"}` |
| POST | /api/auth/code | no | `{email}` | 200 `{message}`: a 6-digit login code is emailed (for any address; the answer never says whether an account exists). 429 `RATE_LIMITED` if the last code was sent under 60 s ago. 503 `EMAIL_FAILED` if the email could not be sent |
| POST | /api/auth/code/verify | no | `{email, code}` | 201 `Token` when this login created the account, else 200 `Token`. 400 `INVALID_CODE` for a wrong, expired, used or replaced code (the message says how many tries are left; 5 wrong tries end the code) |
| POST | /api/auth/signup | no | `{email, password}` | Off in Release 1 (`PASSWORD_LOGIN_ENABLED=false`): 404 `NOT_FOUND`. When on: 201 `Token` |
| POST | /api/auth/login | no | `{email, password}` | Off in Release 1: 404 `NOT_FOUND`. When on: 200 `Token` |
| POST | /api/auth/google | no | `{id_token}` (Google ID token) | 200 `Token` (creates user if new) |
| DELETE | /api/user | yes | `{confirm: "DELETE"}` | 204. Deletes the account, CV, uploaded file, suggestions and login codes; funnel events stay without the user link. Every session ends. 422 if `confirm` is not "DELETE" |
| POST | /api/auth/refresh | yes | - | 200 `Token` (a fresh 7-day token) |
| POST | /api/auth/logout | yes | - | 204 |
| GET | /api/user | yes | - | 200 `User` |
| POST | /api/cv/upload | yes | multipart `file` (PDF/DOCX, max 10MB) | 201 `CV` (parsing_status "pending"; parsing runs in the background, poll `GET /api/cv`) |
| GET | /api/cv | yes | - | 200 `CV` or 404 `NOT_FOUND` |
| GET | /api/billing/balance | yes | - | 200 `Balance` (replaces `GET /api/suggestions/quota`) |
| POST | /api/suggestions | yes | `SuggestionRequest` | 201 `Suggestion`. 402 `PAYMENT_REQUIRED` when the free suggestion and the credits are used up (checked before any AI call; nothing is charged by this call, a suggestion for the same undecided text is returned as it is). 422 `VALIDATION_ERROR` for empty text (except `headline` and `summary`, which may be empty: a headline is then written from the CV's current roles and summary, 422 if the saved CV has neither; a summary is written from the CV's roles, education, skills and job/project descriptions, 422 if the saved CV has none of these. A non-empty summary is only reworded: its content is kept, as it may be a positioning statement for the next role) or text over 5,000 characters. 503 `SUGGESTION_FAILED` if the AI call fails (not counted) |
| PATCH | /api/suggestions/{id} | yes | `{status: "accepted" \| "declined"}` | 200 `Suggestion`; 404 `NOT_FOUND` if it is not the user's |
| PATCH | /api/cv | yes | `CVSave` | 200 `CV`. Creates the CV (parsing_status "not_uploaded") if the user has none. A section whose parse part is still pending, or has finished but is not in `applied_parts`, is not replaced by an empty value from the client (a non-empty value typed meanwhile is kept); every other section is replaced by the client's. 422 `VALIDATION_ERROR` if `content` is not an object, is larger than 256 KB as JSON, or `applied_parts` has unknown values |
| PATCH | /api/cv/privacy | yes | `{privacy: "private" \| "public"}` | 200 `CV`. Creates the CV (like PATCH /api/cv) if the user has none. 422 `VALIDATION_ERROR` for other values |
| DELETE | /api/cv | yes | - | 204. Deletes the CV (canvas, parsed data, uploaded file); the account stays and suggestions keep counting toward the month. 404 `NOT_FOUND` if there is no CV |
| GET | /api/cv/download | yes | - | 200 `application/pdf` of the saved `content` in the Classic template, `Content-Disposition: attachment` ("<Name> CV.pdf"). All plans. 404 `NOT_FOUND` if nothing is saved yet. 503 `PDF_FAILED` if the PDF cannot be made |
| GET | /api/cv/export | yes | - | 200 `application/json`: the saved `content` as JSON Resume v1.0.0, with `meta.cvsmith = {privacy, customSections?}`; attachment "<Name> CV.json". Uses one bought export: 402 `PAYMENT_REQUIRED` when there is none (the export is given back if it fails). 404 `NOT_FOUND` if nothing is saved yet |

## Rules
- Password: min 8 chars, at least 1 letter and 1 number. Email normalized to lowercase.
- Sessions: the access token lasts 7 days and carries `ver` (`users.token_version`); `POST /api/auth/refresh` (auth) returns a fresh `Token`, called by the app while the user is active, so 7 days without activity end the session. Bumping the version ends every session.
- Invite-only mode (`INVITE_ONLY=true`, used for the pilot): `POST /api/auth/code`, `/api/auth/code/verify` and `/api/auth/google` answer 403 `NOT_INVITED` for addresses that are neither invited nor existing accounts. Invites are managed with `python -m app.cli invites add|remove|list`.
- Rate limits (429 `RATE_LIMITED`): login codes 5 per address and 20 per IP per hour; code checks and Google logins 30 per IP per 10 minutes. Skipped if Redis is unavailable.
- Release 1 logs in with a one-time email code (decided 2026-10-15): codes are 6 digits, valid 10 minutes,
  single use, replaced by a newer code, and stored only as a keyed hash. The first code login creates the
  account with `email_verified = true`; there is no separate verification step.
- Access token JWT (HS256), 7-day expiry, `sub` = user id, `ver` = token version; renewed with POST /api/auth/refresh while active.
- Passwords hashed with bcrypt; users signed up via Google have null password_hash; login with password for such users returns `INVALID_CREDENTIALS`.
- Google sign-in with an email that already has an account links to that account (Google must report the email as verified). If that account's email was never verified, its password is removed on linking, so only the Google owner can sign in; a verified account keeps its password.
- CV parsing is asynchronous: pending -> in_progress -> complete | failed. The upload never waits for it. Parsing first saves the `contact` part (pattern-based, instant), then runs three AI parts in parallel; each part's data is saved to `json_resume` and its `parsing_parts` entry set as soon as it finishes, while `parsing_status` is still `in_progress`, so clients can show parts early. `complete` = every part finished and at least one AI part (basics, experience, extras) succeeded (failed parts are `failed` in `parsing_parts`; `parsing_error` stays null). `failed` = no part succeeded, or the file could not be read (all parts `failed`, `parsing_error` set). `json_resume` uses JSON Resume field names for: basics (incl. location, profiles), work, education, skills, certificates, languages (`language`, `fluency`), awards (`title`, `awarder`, `date`, `summary`), volunteer (`organization`, `position`, `startDate`, `endDate`, `summary`, `highlights`), projects (`name`, `description`, `startDate`, `endDate`, `url`, `highlights`), interests (`name`, `keywords`). Empty fields are omitted; list sections are always present once parsed. Extension: `work[].current` (boolean) is true only when the CV states the role is ongoing. Extension (2026-11-04): `customSections` = `[{title, text}]`, sections of the CV's own that describe the career as a whole (e.g. "Service delivery leadership", "Specialities"), heading and text as written; the Canvas shows each under Others as a custom section with that title. A section of project items ("Key project experience", "Projects") becomes one `projects` entry per item (name from the item's own words, description as written); the summary is the profile paragraph only. When a CV has a detailed work experience section and also a list of positions held at the same employers ("Positions held"), the detailed section sets the work entries (employer, title and dates as written there) and the list is kept at the start of that employer's `summary` as "Positions held:" plus one position per line, dates as written; no extra entries are made from it.
- One CV per user in R1 (new upload replaces the existing record). A new upload also clears the working CV: the new
  CV replaces the user's edits (the frontend asks the user to confirm first when `content` is not null).
- Saving: the frontend auto-saves about 2 s after the user stops editing. The parser writes each finished part into the
  working CV (only into fields and lists that are still empty, so it never overwrites what the user typed); PATCH replaces
  the sections whose parts have finished. On load the frontend takes `content` and, while parsing runs, adopts each part
  that finishes (filling empty fields only). Last write wins between two open tabs. New CVs default `privacy = "public"`.
- "Accept N suggested improvements" (Canvas ATS panel, users with credits) replaced "Improve all". It is client-side:
  when the panel opens it asks `POST /api/suggestions` once per job and project description (the server reuses a
  suggestion it already wrote for the same undecided text), skips any with `missing_details`, and N is the number
  that changed. Accepting records `accepted` for each (one credit each; it stops on 402 `PAYMENT_REQUIRED`) and
  applies the text; a description edited since is not applied. "Undo" restores the text and records `declined`
  (credits used are not given back). The summary and headline keep the one-at-a-time 💡. No new endpoint.
- Suggestions (house style: `.claude/skills/cv-house-style/SKILL.md`): one request improves one whole field.
  Payment: 1 free per calendar month (UTC), then credits; a credit is taken when the suggestion is **accepted**
  (`PATCH` with `accepted`; 402 `PAYMENT_REQUIRED` if there is none, and then the text is not applied). Applying an
  accepted suggestion is done by the client (it replaces the field, then auto-saves).
  Suggestion text is stored for the decision and deleted with the user.
- CORS origins from env `CORS_ORIGINS`; `Content-Disposition` is exposed so the browser can read download names.
- Downloads use the last saved `content`: the client saves pending edits first.
- No Apple sign-in in Release 1.

## Dashboard (built 2026-10-29)

Home for logged-in users (see `docs/USER_JOURNEYS.md`). Scores are computed on each read from
the saved CV (`content`); nothing is stored. The "before" ATS score is the one exception: it is
saved once when the CV is parsed (the uploaded file is deleted, so only numbers and check names
are kept). See the ATS section below for what is still open.

```ts
CvStrength = { percent: number,                 // 0-100, sum of section points
               sections: { key: "contact" | "summary" | "experience" | "education" | "skills"
                                 | "projects" | "others",
                           label: string, points: number, max: number, complete: boolean }[],
               next_step: { section: string, text: string, points: number } | null }
            // next_step: the lowest-scoring section that adds the most points; null at 100%

AtsScore = { score: number,                      // 0-100, Mode A (docs/ATS_FRAMEWORK.md)
             checks: { id: string, label: string, passed: boolean,
                       points: number,           // earned, on this mode's scale (A1 14, A2 14, ...)
                       max: number,              // what the check is worth
                       fix: string | null,       // null when passed; names the real check
                       group: "searchability" | "writing" | "hard_skills" | "job_fit",
                       fix_kind: string | null }[], // what the Canvas can do, see "ATS score panel" below
             groups: { key: string, label: string, points: number, max: number,
                       percent: number, issues: number }[],   // the bars; a group with no applicable check is left out
             // Checks that do not apply are left out of `checks` and of the score (not zero).
             first_fix: { check_id: string, text: string, points: number } | null,
             framework: string }                // e.g. "ats-framework-v2"

Dashboard = { state: "no_cv" | "parsing" | "ready" | "needs_details",
              ats: AtsScore | null,             // current score; null when state is "no_cv"
              plan: "free" | "pro" }
```

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| GET | /api/dashboard | yes | - | 200 `Dashboard`. `state` is "no_cv" when the user has no CV (404 is not used here); "parsing" while there is no saved canvas and `parsing_status` is pending or in_progress; "needs_details" when there is no saved canvas and parsing failed; "ready" otherwise. `cv_strength` and `ats` are null unless "ready". `ats` is also null if scoring failed (logged), never a made-up number |
| GET | /api/ats | yes | - | 200 `{ after: AtsScore \| null }`: the working CV as the Classic PDF (the parsed CV until the user edits it). No CV: `after` is null. The "before" number of a session is kept by the browser (stage 8) |
| POST | /api/next/viewed | yes | - | 204. Funnel step `next_viewed` (step only), sent when the "what next" page opens |

Rules:
- Points for CV strength, per section (proposal, to confirm before build):
  contact and headline 20 (name, email, phone number, headline: 5 each; **changed 2026-11-05**: the phone number counts,
  and an email the CV lacks is taken from the account the user registered with, so it is never asked for);
  summary 10 (not empty); work experience 30 (at least one role with title, employer and dates); education 10;
  skills 10 (at least 5; was 15, 5 points moved to the phone number); projects 10; certifications and others 10.
  The total is 100. Each incomplete section has `advice` saying exactly what is missing (a role without dates asks
  for the dates and names the role) and `issues` (changed 2026-11-05), one entry per thing that still costs points:
  `{label, points, advice, target}`, where `points` is what fixing it adds (+5 for a missing phone number, +20 for a
  role's dates) and `target` is the Canvas section where it is fixed (`personal`, `summary`, `experience`,
  `education`, `skills`, `projects`, `others`). Contact lists each missing part (name, email, phone number,
  headline) as its own issue. `next_step` is the first issue of the area with the biggest gain: `text` is its advice
  (no "to reach N%"), `points` its points, `target` its Canvas section.
- `next_step.text` names the section and the points it adds, e.g. "Add two roles with dates to
  reach 90%". It never says "compliant" or promises a job outcome.
- The dashboard never shows a 0% score for "no_cv"; it shows the upload prompt instead.
- Job alignment is not part of this response. It has its own endpoints ("Job alignment" below).

### ATS format score

Framework and points: `docs/ATS_FRAMEWORK.md` (id `ats-framework-v2`). Mode A (CV only) is the dashboard
score; Mode B (with a job spec) is shown in job alignment. Word lists: `docs/ATS_RULES.md`
(code: `backend/app/services/ats/lists.py`).

Built 2026-10-29: Mode A and the dashboard/Canvas display. The Mode B scoring rules are in the code
(`ats/score.py`) and are used by job alignment (below).

On the Canvas the ATS card lists every check (points, fix) and is worked out again about 1.5 s after each
finished save (a PDF is only rendered again when the content changed).

How each check is measured (decisions the framework left open; change them here first):
- **Where facts come from.** Layout facts (A1, A2, A4, A11) are read from a file: the upload when it is
  parsed, and the PDF made from the saved CV (rendered with the same Chromium as the download; kept on the
  CV row with a hash of the content, so a PDF is only made again when the content changed). Only the numbers
  are kept; the upload is deleted as before. Text checks (A3, A5-A10) read the saved CV (`content`), or the
  parsed data (`json_resume`, mapped to the canvas shape) before the first save.
- **No file or no PDF.** If no layout is available (the PDF could not be made), A1, A2, A4 and A11 are
  left out as "not applicable"; the score is earned / applicable. A CV typed on the Canvas has no "before".
- **A1** text integrity: under 200 characters of text = unreadable (0); garbled characters (replacement or
  private-use) over 2% of the text, or over 40% of lines of two characters or fewer = scrambled (half
  points); otherwise ok.
- **A2** counts how many of Professional experience (or Work experience, or Work history), Education and
  Skills appear as heading lines in the file's text (accepted variants in `lists.py`): 3 = full, 1-2 = half,
  0 = none. Plain "Experience" does not count (decided 2026-10-31). The Classic PDF template heads the work
  section "Professional experience".
- **A4** is an estimate: Word files count tables, text boxes and drawings, and whether the email or phone sits
  only in a header or footer (`layout.header_contact`, 2 points); in a PDF only images (as icons) can be
  counted, so tables, text boxes and header contact there are not detected. The check says "(estimated)".
- **A12** every role has a job title and an employer (blank entries ignored): all = full, at least half = half.
- **A5** all dates one format (all month+year or all year-only) and every job has a start date, no end
  before its start = full; mixed formats = 4/9; a job without a start date, a non-date, an end before a
  start, or no jobs = 0.
- **A6-A10** read every bullet of every job and project description (a description without bullet marks
  counts each line). A strong verb matches in any form (managed, manages, managing). Only past-tense
  first words not on the list and not weak are recorded for review (kind `verb`).
- **A11** pages: from the PDF; for a Word upload only if the file states its page count.
- **First fix:** the applicable check that lost the most points; `points` is that loss on the 100 scale.
- **Unmatched terms** (`unmatched_terms`) are recorded once per upload, when the "before" score is made,
  never on each dashboard read.
- Mode B choices (not shown to users yet): B3 counts a skill in the latest role, or in a role that ended
  within 3 years, as recent (4); in older roles only 2 of 4 (stored as half); in the skills list only
  a quarter. B5 gives half points for a different rung of the same family and for the two related-family
  pairs named in `ATS_RULES.md` (only those two are listed; more pairs are added through review).

CV strength points are the rules above, with partial credit for contact (5 points each for name, email, phone
and headline), skills (2 points each up to 5) and a work role without all of title, employer and dates (10 of 30).

### One score (framework v3, added 2026-11-06; stage 1 of `docs/GUIDED_CANVAS_PLAN.md`)

Built 2026-11-06 (backend `ats/score.py`, `ats/service.py`; Canvas and Dashboard buttons). The numbers in the table below were reproduced with the
real code. A "Go to" button on a section with no entry yet (for example education) focuses its "Add" button.

CV strength and the ATS score become one score. Same endpoints and shapes: `GET /api/ats`, `/api/dashboard`'s `ats` and
`POST /api/ats/preview` return the score as before, with `framework: "ats-framework-v3"`.

- **New checks** (points and rules in `docs/ATS_FRAMEWORK.md`): C1 Summary present, C2 At least 5 skills, C3 Education present,
  C4 Headline present (group `completeness`), and A13 Summary is concise, 100 words or fewer (group `writing`).
- **Groups** come in this order: `completeness` ("Completeness"), `searchability`, `writing`, then `hard_skills` and `job_fit`
  in Mode B. A group with no check is left out.
- **Fix kinds** (what the Canvas offers): C1 and A13 `go_summary`, C2 `go_skills`, C3 `go_education`, C4 `go_contact`. The
  three new kinds are drawn as "Go to summary", "Go to skills" and "Go to education" buttons that open the Canvas at that
  section (the Dashboard list gets the same buttons).
- **`cv_strength` was removed in stage 6** from `/api/dashboard` (it was kept, deprecated, until the Dashboard showed the one score
  (stage 6 of the plan), then it is removed.
- **The "before" score** (the uploaded file) is stored with its `framework`. When the stored one is not v3 it is worked out
  again on read from the parsed CV (`json_resume`) and the stored layout facts, so a before and an after score are never on
  different frameworks.
- **Scale.** Score = earned / applicable maximum * 100, so no existing point changes and adding checks keeps the scale. Projects,
  certifications, languages and awards no longer count.
- **Locked scores** (no credits): the counts in the teaser include the new checks.

Checked on three real CVs (the test CVs are real people's and are not committed), Mode A, same layout facts for both:

| CV | ATS score v2 | CV strength | One score v3 | Areas (completeness / searchability / writing) |
|---|---|---|---|---|
| Thirumalairam | 80 | 80% | 80 | 76 / 97 / 54 |
| Thirumalairam, after suggestions | 95 | 80% | 92 | 76 / 97 / 92 |
| Parthasarathy | 78 | 90% | 83 | 100 / 86 / 69 |
| Parthasarathy, after suggestions | 86 | 90% | 88 | 100 / 86 / 86 |
| Yoga CV | 71 | 65% | 74 | 81 / 78 / 62 |

The one score sits between the two old numbers or within a few points of the ATS score. The new checks that fired: C3 (the
Thirumalairam parse found no education), C4 (the yoga CV has no headline). No test CV has a summary over 100 words (58, 89 and
22), so A13 has not fired on real data yet.

### ATS score panel (approved 2026-10-31; mock "ATS score visual")

A ring with the score (a neutral ring; each bar is orange under 50, amber 50-79, green 80 and over, never blue; the number is always shown) and one bar
per group: Searchability (A1-A5, A11, A12), Writing (A6-A10) and, in job match, Hard skills (B1-B3) and Job
fit (B4-B7). "N issues to fix" opens only that group's failing checks (collapsed by default), each with its
points, what to change and, where there is one, a button chosen by `fix_kind`:

| fix_kind | Button on the Canvas |
|---|---|
| `dates_format` | "Show years only on every date": every date becomes the year only (a month cannot be added where it was never given). Automatic, with Undo |
| `improve_wording` | With credits: "Accept N suggested improvements" (replaces "Improve all" in the panel, see "ATS score for users without credits"). (A6 uses `go_experience` instead when only weak openers such as Supported or Helped remain: the suggestions leave those alone because they cannot tell what the person did.) Free: jumps to the job descriptions, where each has a 💡 |
| `go_contact`, `go_experience`, `go_sections` | Jumps to that part of the Canvas with the field focused; only the user knows the answer (phone, location, numbers, a job title) |
| none | No button (layout of the file, length) |

"Fix all" (Canvas) applies every automatic fix (today: `dates_format`) and offers Undo; it is shown only when
there is one. The suggestions ("Improve all") stay a separate, AI step. The panel sits above the PDF preview
on the Canvas; on the dashboard it is the same ring and bars inside the card that opens the Canvas, and in job
alignment the ring shows the score after the ticked changes. Nothing here invents a fact.

Contact details found in a Word file's header or footer are filled in when the file is parsed (pattern match,
never sent to the AI).

### Data (migration 0010)

`cvs.ats_before` (JSON, nullable): `{score, checks, first_fix, framework, layout}` of the uploaded file, set when
parsing completes, cleared by a new upload. `cvs.ats_layout_after` (JSON, nullable): `{hash, layout}` of the PDF
made from `content`. `layout` = `{text, headings, tables, textboxes, icons, pages}`: numbers only.

## Job alignment (approved 2026-10-29; mocks in the design file, boards "Align to job")

Bought feature (one alignment each). The user pastes a job spec on `/align`; the result is on `/align/{id}`. A run shows the Mode B
score (docs/ATS_FRAMEWORK.md), a proposed headline (positioning), gaps, and ideas to consider. The user then
either updates the saved CV with the changes they ticked, or downloads a PDF with the same changes for this
job only. The saved CV is never changed by a run or by a download.

```ts
JobRequirements = { job_title: string, core_skills: string[], secondary_skills: string[],
                    years_required: number | null, needs_management: boolean,
                    sector: string | null }      // sector: a name from docs/ATS_RULES.md section 5, or null
Gap = { skill: string, importance: "core" | "secondary",
        status: "covered" | "missing",
        by_headline: boolean }                    // missing, but the proposed headline contains it
Alignment = { id: string, created_at: string,
              requirements: JobRequirements,      // what we read from the spec; the spec itself is not kept
              positioning: { current: string, proposed: string } | null,  // the headline; null: none that stays true to the CV
              summary: { current: string, proposed: string } | null,      // the professional summary, same rules; null on runs made before 2026-10-31
              gaps: Gap[],
              consider: string[],                 // ideas only, never added to the CV (at most 3)
              score: AtsScore }                   // Mode B of the saved CV; checks include B1-B7 that apply
Selection = { use_headline: boolean, use_summary: boolean,   // use_summary defaults to false
              skills: string[] }                             // skills: names of missing gaps to add
```

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| POST | /api/alignment | yes | `{ job_spec: string }` (80-20000 chars) | 201 `Alignment`. 402 `PAYMENT_REQUIRED` when the user has no bought alignment (taken before the AI call, given back if the run fails); 404 `NOT_FOUND` if the user has no saved CV (`content` is null: open the Canvas first); 503 `ALIGNMENT_FAILED` if the AI step failed (nothing stored or counted) |
| GET | /api/alignment/{id} | yes | - | 200 `Alignment` (404 if not the user's) |
| POST | /api/alignment/{id}/preview | yes | `Selection` | 200 `AtsScore`: Mode B of the saved CV with the selection applied, recomputed by the rules (no AI). Used live while the user ticks |
| POST | /api/alignment/{id}/apply | yes | `Selection` | 200 `CV`: the selection is applied to the saved CV (headline and/or summary replaced; skills appended if not there already). The client then opens the Canvas |
| POST | /api/alignment/{id}/download | yes | `Selection` | 200 PDF of the saved CV with the selection applied, named "Jane Doe CV - Job title.pdf". Nothing is stored. PDF only: JSON export stays with the base CV |

Rules:
- One run = one bought alignment (`Balance.alignment_tokens`). A run that fails gives it back.
- The job spec text is read once by the AI and not stored, logged or sent anywhere else. The run keeps the
  requirements (shown on the result) and the result.
- The AI reads the spec into `requirements`; everything scored afterwards is the fixed rules (Mode B). A second
  AI call writes the proposed headline and the ideas from the requirements and the CV's facts (not the spec),
  in the house style. The headline is dropped (`positioning: null`) if it names a skill, employer or person the
  CV does not contain (same guard as suggestions). Ideas never claim anything about the user's history.
- The proposed summary (added 2026-10-31) rewords and reorders the current summary and the CV's facts to lead
  with what the job asks for, using the job's wording where the facts support it; empty summary: written from
  the facts. It is dropped (`summary: null`) if it names a skill, employer or person the CV does not contain,
  contains a number the CV does not, contains any skill listed as missing (that would claim it), or is more
  longer than 500 characters and more than 1.5 times the current summary (plus 60 characters). Unchanged text is not a proposal.
- `skills` in a Selection must be names of `missing` gaps of that run; `use_headline` / `use_summary` need a
  proposal on that run; anything else is a 422.
- Nothing is added to the CV unless the user ticked it. "Dismiss" is only on the screen (not stored).
- Mode B unmatched terms (skill, title, sector, requirement kinds) are recorded for review once per run.
- Funnel events: `alignment_run` (step only); a job PDF records `pdf_downloaded` with `{"job_version": true}`.
- Data (migration 0011): table `alignment_runs` (id, user_id, cv_id, requirements, result, created_at), deleted
  with the user; `cv_id` is set to null when the CV is deleted (the run still counts toward the quota).

## Suggestion effectiveness and ATS monitoring (approved 2026-10-28)

Purpose: learn what suggestions and ATS rules do, without personal data leaving the database
except as counts and reviewed terms. Nothing here is shown to users. No new public endpoints:
reports are CLI commands for the admin (like `python -m app.cli invites`).

### Data

```ts
// Migration 0009. Suggestion table: one new nullable column.
suggestions.edited_at: timestamp | null   // first time the user changed the text after accepting

// New table. No user id, no CV content.
unmatched_terms = { id: uuid, kind: "title" | "sector" | "skill" | "verb" | "requirement",
                    term: string (≤60 chars, lower case, single spaces),
                    count: int, first_seen_at: timestamp, last_seen_at: timestamp,
                    status: "open" | "ignored" | "resolved" }
                  // unique (kind, term)
```

### Recording rules

- `record_unmatched(kind, raw)`: normalise (trim, lower case, collapse spaces). Drop the term if
  it is empty, longer than 60 characters, has more than 4 words, or contains a digit or "@".
  Otherwise insert or increment `count` and update `last_seen_at`. Never raises: failures are
  logged and ignored, so a user's action is never slowed or broken (same rule as funnel events).
- Recorded by the ATS scoring code, once per upload when the "before" score is made (built 2026-10-29).
- `ignored` items are never reported again. `resolved` = added to a list.

### Endpoints

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| POST | /api/suggestions/{id}/edited | yes | - | 204. Records `edited_at` once, the first time the user changes the text of an accepted suggestion. Idempotent. 404 `NOT_FOUND` if the suggestion is not the user's or is not accepted. No text is stored or returned |

The client calls it once, when the user first edits a field whose suggestion they accepted. A
failed call is ignored; it never blocks editing.

### CLI (admin)

```
python -m app.cli suggestions report [--weeks 4]
  per field and week: accepted, declined, unchanged, pending (ignored), edited_after_accept
  counts only; no text, no user ids

python -m app.cli unmatched report [--min-count 5]
  open items with count ≥ min-count, grouped by kind, most seen first; prints term, count,
  first and last seen. Nearest existing canonical names shown for skill terms (close spelling)

python -m app.cli unmatched ignore "<kind>" "<term>"
python -m app.cli unmatched resolve "<kind>" "<term>"   # after the list or alias is added
```

Cadence: `unmatched report` weekly, `suggestions report` monthly.

### Evaluation set

- Location: `backend/evals/`. Cases in `cases.json`: 20–30 invented CVs (no real people), across
  software, HR, finance, sales, operations, manufacturing, automotive, pharma, FMCG and a fresher.
  Each case: the CV content, the field to improve, and expectations.
- Run on demand, never in pytest or CI (calls the real Claude API and costs credits):
  `cd backend && python -m evals.run_suggestions [--case ID] [--repeats N]`. Needs `ANTHROPIC_API_KEY`
  or `CVSMITH_CLAUDE_KEY`. Output varies between runs, so compare pass rates over 2 or more runs.
- Automated checks on every suggestion:
  1. no invented numbers: every number in the suggestion appears in the field or the CV
  2. no first person ("I", "my", "me")
  3. no invented content for an existing summary: suggestion ≤ 1.5 × the original length
  4. expectation: `changed` true or false as the case says (`null` = not asserted)
  6. no unlisted skills or employers: every capitalised word in the suggestion (except the first word
     of a sentence or bullet) appears in the field or the CV. No word limit is set for summaries.
  5. (retired 2026-10-28) the writer's "changed" flag. A suggestion is now a change when its text
     differs (`is_change`: whitespace and letter case alone are not changes). The flag is ignored,
     so a rewrite is never dropped.
- A case the API would refuse (e.g. an empty summary with no CV facts) is run through the same
  request rules (`prepare_request`, shared with the API) and recorded as "no change", not as a crash.
- Output: a summary per check, and one JSON file per run in `backend/evals/results/` (git-ignored),
  named by date and prompt hash (`cv_house_style` + `TASK` text). Results are compared across
  prompt versions by the same runner.
- Prompt version 3 (2026-10-28, approved): house-style rule 14 (an objective is replaced by a factual
  statement from the CV, or left unchanged if there are no facts). The task text had contradicted it
  and was aligned; the CV facts are now sent with every summary, so the writer has facts to replace
  an objective with. Results (2 runs, hash 09292fc3f0a0): no invented numbers 50/50, no first person
  50/50, expected change 50/50, no unlisted skills or employers 50/50, summary not longer 49/50 (the
  1.5× limit now applies to positioning statements only; an objective is replaced, so it may grow).
  Prompt caching is on for suggestions and for the CV parser: about 123,000 input tokens were read from
  the cache in one 50-result run, against none written in the second run.
- Pass rule: a prompt change is accepted only if no check regresses compared with the last run,
  measured over the same number of repeats.
- Prompt version 2 (2026-10-28, hash e182839854e6): weak-phrasing rules 12 and 13 added to the house
  style. No baseline yet: the Anthropic credit balance ran out, so the run could not be done. The
  `sales-projects-weak` and `auto-experience-weak` expectations are now not asserted.
  Result (2 runs, 50 results, hash e182839854e6): no invented numbers 50/50, no first person 49/50,
  summary not longer 48/50, expected change 47/50, no unlisted skills or employers 50/50. 29 of 50 were
  changes. Still failing: the objective summary (kept unchanged, with "I"), the fluff summary (rule 13
  not followed), and the pharma summary growth. The acronym expansion (rule 9) is allowed by the check.
- Baseline for prompt version 1 (2026-10-28, after the text-decides fix, 2 runs, prompt hash 61884741441e): no invented
  numbers 50/50, no first person 50/50, summary not longer 48/50, expected change 44/50.
  28 of 50 results were changes (22 before the fix). Only 2 of the 28 were trivial edits.

## Suggestions meet the ATS checks (added 2026-11-05)

Accepting suggestions must not leave the checks they target failing, or lower the score. Found with a real CV: the
suggestions split 15 bullets into 20 (10 under 15 words), left one verb opening five bullets, and the score fell
from 65 to 58 (the new bullets had no numbers, so "Achievements have numbers" lost all its points).

- For job and project descriptions the writer is given limits: every bullet 15 to 30 words, never more bullets than
  before, keep the numbers, and the opening-verb limits for the rest of the CV (`<verb_limits>`: a verb may open at
  most four bullets in the whole CV; the counts come from every other bullet in the saved CV).
- The answer is checked (`suggestion_quality.py`): more bullets than the original, fewer than 80% of the bullets at
  15 to 30 words and no better than before, or a verb pushed over the limit. Any such problem, or lost details,
  is named to the AI in one more request. If the second answer still loses details, adds bullets or has a lower
  share of 15 to 30 word bullets than the text, nothing is offered (`changed: false`, nothing charged). At most one
  extra AI call.
- Added 2026-11-05 (found on a second CV: 7 of 14 bullets in range after accepting): the writer is told which bullets
  of the description are under 15 or over 30 words (`<bullet_lengths>`, numbers only). A bullet over 30 words may be
  split in two, so a description may have one more bullet per such bullet (short ones are joined, so the CV does not
  gain bullets). A rewrite is asked again whenever fewer than 80% of its bullets are in range, even if better than
  before; it is still offered when better than the original.
- A suggestion written before the server started is not reused (it was written by older rules): after an update the
  panel asks again.
- The Canvas, under "Bullets are 15 to 30 words" once the suggestions have run, lists the jobs and projects whose bullets
  are still outside the range (counts only) and says they need the user's own words.
- Canvas layout (mock approved 2026-11-05): the failing Writing checks are in two boxes. "Our suggestions fix these" lists
  the checks of kind `improve_wording` with one "Accept N suggested improvements" button (it rewrites whole
  descriptions, so they are fixed together; one credit per description). "Needs you" lists the rest. After accepting,
  or when there is nothing to accept, every check still failing is under "Needs you", with one "Go to work experience"
  button and, for bullet length, the jobs whose bullets are outside the range. The check texts never refer to our lists.
- Preview (added 2026-11-05, after the box promised four fixes and two remained): `POST /api/ats/preview` with
  `{changes: [{field, entry_id?, text}]}` scores the saved CV now and with those texts in place (both scored with the saved CV's layout facts, so the
  figures are on the scale of the score shown; nothing saved, nothing charged) and returns `score_now`, `score_after`, `checks_now`, `checks_after` (id, passed,
  points). 402 `PAYMENT_REQUIRED` without credits, 404 without a CV. After writing the suggestions the Canvas calls it once:
  "Our suggestions fix these" lists only the checks whose points would go up (heading "improve" when one still would not
  pass) and shows each check's own predicted gain, with the score's total gain; the other failing checks go straight to "Needs you". If the call
  fails, every wording check is listed as before. A rewrite that still has filler words ("various", "etc.") is asked again.
- Speed (2026-11-05): a suggestion took about 30 s per AI call (about 4,800 of 5,400 output tokens were thinking) and big
  descriptions need a second call, written one after another by the Canvas. The writer now sets the thinking effort
  (`SUGGESTION_EFFORT`, default `medium`; empty = the model's own, slower default) and the Canvas asks for up to three
  descriptions at once. On the Thirumalairam CV: 130 s to about 20 s; the score after suggestions stayed at 81 to 97 (default
  effort: 90 to 97).
- The Canvas panel's "Before your edits" is the uploaded file's score until suggestions are accepted. From then on it reads
  "Before the suggestions" and is the score just before the latest accept (kept in the page; a reload goes back to the
  upload's score).
- **The professional summary: 100 words at most** (added 2026-11-06, stage 2 of `docs/GUIDED_CANVAS_PLAN.md`; house-style rule 17,
  check A13). A summary over 100 words is sent to the writer with `<summary_length>` ("shorten it, leave out the least
  important details, keep the strongest claims, names and numbers, add nothing"). A rewrite over 100 words is asked again
  once with the limit named; if it is still over, or under 25 words for a summary that had to be shortened, nothing is offered
  (the text is returned unchanged, nothing is charged). A summary that must be shortened is exempt from the lost-details guard
  (it has to lose details; the user confirms). A new summary (empty field) is also at most 100 words. Real API: a 116-word
  summary became 79 words keeping its numbers and certifications and dropping "passionate" and "looking for"; an 89-word summary
  became 80; an empty summary was written at 76 words from the CV's facts; each took 2 to 3 s. The Canvas shows "N of 100
  words" under the summary (it warns, never blocks).
- **A rewrite never lowers the score** (found by testing 2026-11-06: "Score if you apply: 83 to 82" and the rewrite was offered; it had
  dropped numbers from bullets). After the other checks, `write_checked` puts the rewrite into a copy of the saved CV
  (`ats/facts.apply_texts`) and compares the points of every check with and without it (no layout, the same for both). If the total
  goes down, the rewrite is asked for once more with the checks that got worse named (`LOWERED_NOTE`); if it still lowers the
  score it is not offered (text unchanged, nothing charged). Not applied when the CV is not saved or the entry is unknown. Real
  API on two CVs (8 jobs): no rewrite lowered the points; two came back unchanged.
- On the first CV: 65 to 77, all four writing checks passing, twice with the real API.

## Suggestion guard: lost details (added 2026-11-05)

A suggestion must never lose what the text said (house-style rule 11). After the AI answers, a rewrite is refused when
half or more of the original's numbers are gone (at least two), or a third or more of its names (capitalised words that
do not open a sentence or bullet; at least two), or a job or project description is under 60% of its length. The AI is
then asked once more with a note to return the complete text. If that also loses details, no suggestion is offered: the
response is `changed: false`, `status: "unchanged"`, the text as it was, and nothing is charged. Found when a
suggestion kept only the first line of a four-bullet description.

## Suggestion guard: missing details (approved 2026-10-28; built after this contract)

A suggestion can name a skill, employer or person that the CV does not contain. It is not rejected.
Instead the user is asked to add that detail to the CV first.

- `SuggestionOut` gains `missing_details: string[]`: the capitalised terms in `suggested_text` that
  do not appear in the field or the CV (the same rule as the evaluation check; the first word of a
  sentence or bullet and the spelled-out form of an acronym the CV uses are not counted). Empty when
  nothing is missing. Returned on the create response only; not stored.
- The suggestion keeps its status (`pending`), and the user can still accept it. The client shows a
  notice: "This suggestion mentions X, which is not in your CV yet. Add it to your experience first,
  or use the suggestion as it is."
- No change to quota: a suggestion with missing details is still a change and still counts.
- The check runs on the same request rules as the API (`prepare_request`); the rule lives in
  `app/services/suggestion_guard.py`, and the evaluation runner imports it, so both use one definition.
- Assumption to confirm: accepting is still allowed (the user decides). If you want it blocked until
  the details are added, say so.

## Name check while typing the Professional Summary (approved 2026-10-29; client-side, no API)

When the user leaves the Professional Summary field, the names in the summary that the rest of the
CV does not contain are listed in a note under the field: "Not in your CV yet: Contoso, Ltd. Add them
to your experience or skills first." It is a hint, not a block: nothing is changed or rejected. The
note is shown on leaving the field, and hidden when the field is focused again.
- Same rule as `suggestion_guard.py` (capitalised words, first word of a sentence or bullet skipped,
  spelled-out acronyms that the CV uses are allowed), ported to `frontend/src/utils/unlistedNames.ts`.
- The "known" words are the rest of the CV: the summary itself is not evidence.
- Only the summary for now. Experience and project descriptions can get the same note later if wanted.
- No API call, no stored data.


## CV parsing speed (2026-11-06)

Measured with the real API on two test CVs (text of the upload, three parts in parallel; the experience part is the slowest):
the model's default thinking took about 12 s typically and 28 s once for one CV; `PARSE_EFFORT=medium` (new setting, default
`medium`; empty means the model's own default) took 8.4 to 8.6 s every time, with the same jobs, dates and bullets. The number of
entries sometimes differs by one on an ambiguous "Earlier Career" block at every setting, so it is not caused by the effort.
`claude-haiku-5-5` was slower (11.6 s) and did not keep the candidate's wording (2 of 17 bullets identical), so it is not used.
Not part of the wait: the layout facts and the before score are worked out after the CV is shown. Text extraction from the PDF
takes about 1.2 s. Per-part times are in the worker log (`docker compose logs celery`: "part ... saved after N s").

On the guided screen (2026-12-22): the score needs a PDF, so it comes a few seconds after the CV. Until then the screen says so and offers what
does not depend on the score: "Add what is missing", the summary, the headline and "Check spelling" (no "up to +N" yet). The job
descriptions and "the details only you know" depend on the failing checks and come with the score. The same saved CV is asked for a
score once, not again for the save made just before it.


## Guided Canvas (stage 4 of `docs/GUIDED_CANVAS_PLAN.md`, built 2026-11-06)

Screen at `/canvas/guided` (no link to it yet; the form Canvas stays at `/canvas` and `/canvas/advanced` until stage 6). No new
endpoint: it uses `GET /api/cv` (via the shared `useCvDraft`), `GET /api/ats`, `POST /api/suggestions`, `PATCH
/api/suggestions/:id`, `POST /api/ats/preview` and `PATCH /api/cv` (autosave).

- **Options** (`guideOptions.ts`), biggest first, from the CV and, when the score has details, from its failing checks:
  Rewrite your job descriptions (A6, A8, A9, A10), Shorten your summary (A13) or Write your professional summary (C1),
  Write your headline (C4), and "Add what is missing" (C2, C3, A5, A7, A12, ...; stage 5 turns this into questions, for now it
  opens the Advanced editor at the first section). Each shows "up to +N", the most its checks could add; the exact figure
  appears on the confirm screen ("Score if you apply: A to B", from the preview endpoint).
- **Confirm screen**: the text now and as proposed (bullets with word counts), what it would give, Apply (1 credit) or Skip. Apply
  takes the credit (`PATCH /api/suggestions/:id` accepted; `PAYMENT_REQUIRED` shows the payment prompt), puts the text in the
  CV, saves, works the score out again and goes to the next text or back to the options, where the option shows Done. Skip
  declines it. A text that is already fine is skipped without a screen and is not charged. A proposal that mentions a name
  not in the CV says so (as the 💡 dialog does) and can be skipped or applied.
- The first option (job descriptions) is written in the background when the options appear, for users with credits, so its first
  confirm screen is ready; nothing is charged for writing it.
- **Score panel**: the one score as a ring with a bar per area, and "+N since you started"; the CV preview updates as
  corrections are applied.
- Not in this stage: "Needs you" questions and Fix a detail (stage 5), the date-format correction, a Dashboard link.

Fixes after the first test of the guided screen (2026-11-06): (1) the ring said 77 and "Score if you apply" started from 80. Two causes: the
ring was only worked out when the page opened, so it did not follow the CV once it had been autosaved (it is now worked out again
about 1.5 s after each finished save); and `POST /api/ats/preview` took its layout facts from a stored copy that could belong to older
content, where the score shown re-read them for the current content (the preview now finds the layout the same way,
`ats_service.after_layout`, so its "now" is the score shown). (2) "Done" and the "+N since you started" note stayed after a new CV was
uploaded: the guide, its score and its written-ahead suggestions now start again when the CV is replaced.

Second fix after testing (2026-11-06): with another CV the first load showed "+39 since you started". Before a CV has been saved,
`GET /api/ats` scores the parse with the layout of the UPLOADED FILE; once it is saved it scores the CV rendered in our template, the
one that is downloaded. On a file with a messy layout those differ a lot (on two clean test CVs by 5 to 6 points; the user's CV,
not available here, by 39). The guided Canvas now saves first and then scores, so its first number, "started" and every later
one are of the saved CV. (The Dashboard still scores an unsaved parse with the file's layout until the first save.)

## Guided Canvas (stage 5): answers, details and events

**`POST /api/suggestions/from-answers`** (auth). Body `{field: "experience"|"projects", entry_id?, did, tools?, numbers?,
context?: {title, company}}`; `did` ("what I did") is required (422 when empty). Writes the description of a job or
project that has none, from the answers only. Returns a normal `Suggestion` (`original: ""`, `status: "pending"`), 201.
Same money rules as any suggestion: nothing is charged when it is written, 402 `PAYMENT_REQUIRED` before any AI call
when there is no free suggestion or credit, the credit is taken by `PATCH /api/suggestions/:id` `{status: "accepted"}`.
Never reuses an earlier suggestion. The text is checked for 15 to 30 word bullets, verb limits and filler and asked for
once more if it fails. **It is never refused for invented details**: names (capitalised words) and numbers that neither
the answers nor the CV contain are returned in `missing_details`, and the app alerts the user, who may still apply it.
Event `suggestion_requested` with `source: "answers"`.

**`POST /api/events`** (auth), 204. Body `{event, option?, source?}` where `event` is one of `guide_option_chosen`,
`guide_correction_applied`, `guide_correction_skipped`, `detail_fixed`, `advanced_editor_opened`, `summary_shortened`;
`option` a short lowercase word (`^[a-z_]{1,30}$`); `source` `ai`, `answers` or `free`. Anything else is 422.

**"Add what is missing"** is one option in the guide (as in the approved mock): questions for a role with no description
and, on the first screen, skills and an education entry to type in. The role is written by `from-answers`; the confirm
screen shows the written role and what is added to Skills and Education with one predicted score and one
"Apply (1 credit)". With no role to write (only skills or education missing) nothing is written and it is free.
`POST /api/ats/preview` accepts two more change fields for this: `skills` (text: comma separated, added to the skills
already saved) and `education` (text: `Degree | School`, added as one entry). Free steps change the CV in the browser
and are saved by the normal autosave (`PATCH /api/cv`); they call no AI and charge nothing.
"Fix a detail" (free) covers contact fields, each job's title, employer and dates, each degree and school, and the
summary text, grouped as in the mock.

## Guided Canvas (stage 6): one score, one front door

- **Routes:** `/canvas` is the guided Canvas; the form is the Advanced editor at `/canvas/advanced`. `/canvas/guided`
  redirects to `/canvas`. An old section link `/canvas?go=<section>` opens the Advanced editor at that section.
- **`GET /api/dashboard`** no longer has `cv_strength` (the calculation, its schema and tests are removed). The Dashboard
  shows the one score (`ats`), its areas and "Continue improving" into `/canvas`; New CV, Download PDF and JSON, and Align
  to a job sit together on the second row.
- **Teaser for users without credits** (`details_locked: true`): `checks` is `[]` and `first_fix` null as before.
  `teaser` is now `{ issues, points, items: [{ label, group }] }`: the failing checks by name, biggest first, and the most
  they could add in total. Which bullets, the exact change and the fix text are never sent. The free date fix and the
  `fix_preview`, `fix_points`, `group` and `free_fix` fields are removed (decision D5: dates are fixed in "Fix a detail",
  free, or by a normal correction).
- **Retired screens:** the collapsed ATS panel, its Writing boxes ("Accept N suggested improvements") and the teaser
  component are gone from the Advanced editor; the per-field suggestion buttons stay. The "Show years only" date fix is gone.

## One stored CV (stage 8)

- **Storage:** `cvs.resume` (JSON) is the only stored copy of the CV: extended JSON Resume, with the CVSmith extras under
  the key `x-cvsmith` (`version`: 1 at the top level; per entry `id`, `current`, `yearOnly` and any other draft key; at the top `customSections`,
  `othersOrder`, `extra`). A description the user typed that splitting into `summary` + `highlights` would change (other bullet
  marks, blank lines) is also kept as typed under the entry's `x-cvsmith.description`.
  `content`, `json_resume`, `applied_parts` and `ats_before` are removed. Migration 0013 deletes every saved CV: the app is in
  test and nothing is converted (decided 2026-11-06; **not to be repeated once real users exist**).
- **Conversion in one place** (`app/services/resume.py`): parser fragment to working CV, working CV to the Canvas draft
  (`content` in the API) and back, and the plain export. Nothing else converts: the browser conversion and the second,
  partial copy in the ATS code are removed.
- **`content`** in `GET /api/cv` and `PATCH /api/cv` is the Canvas draft view of the stored resume. A save converts it back
  (keeping the extras of entries that still exist). The draft shape did not change, so the screens did not.
- **`GET /api/cv/export`** returns the stored resume without `x-cvsmith` and the ids: plain JSON Resume.
- **Scores:** `GET /api/ats` returns `{ after: AtsScore | null }` only (`before` is removed). The "before" number is the
  score when the browser session began, kept in the browser per CV; the guided screen shows "+N since you started".
  The unmatched terms are still recorded once per upload, when parsing finishes.
- **Applied parts:** the browser sends `applied_parts` (the parsed parts it has taken) with each save, and takes every
  part that is `complete` on load, because `content` already holds it. Not stored.

## Guided Canvas (stage 9): the details only you know

- **Guide option `details`** ("Add the details only you know"): a session of short questions the browser works out from the
  draft (`frontend/src/components/Guided/detailSteps.ts`): contact details (A3: phone, location, a link; name and email if
  missing), a job title or employer (A12), dates (A5: missing, an end before a start, or two styles), and numbers for bullets
  without one (A7, shown while under 40% of the bullets have a number; at most 5 bullets per job or project). Contact, jobs and
  dates are typed in, change the draft and save by the normal autosave: free, no AI. "Show years only everywhere" is free and
  can be undone in the step. Checks it cannot fix (for example the standard headings) stay as a link to the Advanced editor.
- **`POST /api/suggestions/add-facts`** (auth): body `{field: "experience"|"projects", entry_id?, text, facts: [{bullet, text}],
  context?}`; `text` is the description as it is now, `bullet` counts from 1 in the order the checks read the bullets. A fact
  without a digit is skipped; none left, or a bullet that is not there, is 422. Returns a normal `Suggestion` (201, `original` =
  `text`). The AI puts each fact into the bullet it names and changes nothing else; it is asked once more if a fact is missing from
  the result, and the usual checks apply (15 to 30 word bullets, verb limits, never lowers the score). **Never refused for
  invented details:** a name or number in the result that the text, the facts and the CV do not contain is returned in
  `missing_details` (an alert). Nothing is charged when it is written; 402 `PAYMENT_REQUIRED` before any AI call when there is no
  credit; the credit is taken by `PATCH /api/suggestions/:id` `{status: "accepted"}`. Event `suggestion_requested` with
  `source: "facts"`.
- **Guide option `jobs`** ("Improve your job descriptions", renamed from "Rewrite your job descriptions"): one option and one
  "up to +N" for the four wording checks (A6, A8, A9, A10). Per job or project, in CV order: the rewrite of its description when
  that is still open, then the bullets of that job that still hold back a check (at most 5 per job per pass), one question each
  (`BulletStep.tsx`). A bullet question sends the single bullet as a normal suggestion (`POST /api/suggestions`, `text` = the
  bullet, same `entry_id`); the browser puts the result, which the user may edit, into that bullet only
  (`replaceBullet`). **1 credit** when the suggestion is applied. When the writer cannot improve the bullet without inventing
  facts (`changed: false`), the bullet is **not shown at all**: it is skipped, remembered for this CV in this tab and not asked
  about again (the user decided: do not show what we cannot improve). Typed text gets the free "Did you mean?" first. A
  skipped bullet is offered again on the next pass. The request carries `fix` (the bullet's `kinds`): the writer is told to fix
  exactly that, in the tense of the job (present for the current one), and a rewrite that does not fix it after one more try
  comes back unchanged, so nothing is offered or charged. The old "Still open" wording items and their Advanced editor link
  are gone while bullets are listed.
- **`GET /api/suggestions/weak-bullets`** (auth, credits needed like the details of the score; 402 `PAYMENT_REQUIRED` without):
  `[{field: "experience"|"projects", entry_id, text, kinds: ["short"|"long"|"filler"|"verb"|"repeat"], reasons: [string]}]` in CV
  order, from the saved CV. A bullet is listed only for a wording check that is failing (A9 length, A8 filler, A6 opening verb,
  A10 a verb past its fourth bullet), so fixing it can earn points; all four passing returns `[]`. Free, no AI
  (`app/services/weak_bullets.py`).
- **Events:** `guide_option_chosen` with `option: "details"`; `detail_fixed` per free step with `option` `contact`, `role` or
  `dates` and `source: "free"`; `guide_correction_applied` / `guide_correction_skipped` with `source: "facts"` for numbers.
  `POST /api/events` now also accepts `source: "facts"`.

- **One frame (stage 9):** "Add what is missing" now uses the same session as the details (`steps`: `skills`, `education`, then
  one `role` per role with no description); skills and education are free and save through the autosave; a role description
  uses `POST /api/suggestions/from-answers` as before (1 credit, on accept, event source `answers`). `detail_fixed` options
  also include `skills` and `education`. The earlier combined confirm (role plus skills plus education, one credit) and the
  `skills` and `education` change fields of `POST /api/ats/preview` are no longer used by the app (the endpoint still accepts them).

## Score points and spelling (stage 9, after the user's tests)

- **Score points.** A check's `max` and `points` are check points; the score is `round(earned / available * 100)`, where
  `available` is the sum of `max` of the checks that apply. So a check worth 13 of 130 available adds 10 to the score. Every
  "+N" and "up to +N" shown to the user is in **score points**: `round((max - points) / available * 100)`, and the menu never
  shows more than `100 - score` for an option (found by the user: 77 + 13 + 13 + 4 = 107). `teaser.points` for users without
  credits is in score points too (it was check points). `first_fix.points` already was.
- **`POST /api/spelling/check`** (auth): body `{items: [{id, text}]}` (1 to 40 items, each text up to 4,000 characters);
  returns `{issues: [{id, wrong, right}]}`: likely typos with the right spelling, at most 5 per item. Free: no credit is used,
  nothing is stored or changed. The server keeps an issue only if `wrong` is a whole word in that item's text, is not a number
  or an acronym, and `right` is a small correction of it (so names, tools and other languages are left alone). 503
  `SPELLING_UNAVAILABLE` when the check cannot run; the app then saves as typed. Event `spelling_checked` with `items`, `found`
  and token counts, never text. Settings `SPELLING_MODEL` (empty: the suggestion model) and `SPELLING_EFFORT` (default `low`).
- **In the app:** the browser's own underline is on the fields people type words into; typed skills, job titles, employers,
  degrees, schools and locations in the guide are checked before they are saved ("Did you mean?": Fix or Keep as typed, nothing
  changes without the user's choice); and the menu option "Check spelling" looks through skills, headline, summary, job titles,
  employers, descriptions, projects, education and certifications, one question per typo. Fixes are events `detail_fixed` with
  option `spelling`.
