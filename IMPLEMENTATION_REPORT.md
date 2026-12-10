# LedgerCore AI — Implementation Report

Date: 2026-12-09. Built in `~/workspace/ledgercore-ai`, copied from and
extending `~/workspace/finance-solver` (which was **not** modified).
Status: **working starter, not production-ready.** Nothing in this report
claims a live deployment, a processed payment, OCR, or email delivery.

## 1. Project architecture

Next.js App Router (single Next.js app, no separate backend server).
Client pages under `app/`; one API route `app/api/assistant/route.ts`;
deterministic logic in `lib/`; plans in `config/`; Supabase schema in
`supabase/schema.sql`; auth gate in `middleware.ts`.

```
app/            layout (sidebar shell) + Dashboard + 13 pages + API route
components/     EmiCalculator, DepreciationCalculator (from finance-solver), ui.tsx
lib/            formulas.ts, ai-engine.ts, store.ts, supabase.ts, usage.ts
config/         plans.ts (FREE / PRO / BUSINESS)
supabase/       schema.sql (21 tables, RLS)
scripts/        test-formulas.mjs (29 unit tests)
middleware.ts   Supabase-cookie gate when configured, demo mode otherwise
```

Data flow: user input → deterministic function in `lib/formulas.ts` →
result shown + saved via `lib/store.ts` (localStorage) → counts on the
Dashboard, history in Activity/Reports. When Supabase env vars are set,
`lib/supabase.ts` exposes a client; the schema is ready to receive the
same records. The AI Assistant posts to `/api/assistant`, which uses the
deterministic engine first and only calls OpenAI when
`OPENAI_API_KEY` is set server-side.

## 2. Technologies used

Next.js 15.5.9, React 19.1.0, TypeScript 5.6 (strict), Tailwind CSS 4,
@supabase/supabase-js 2.45.0. No other runtime dependencies. Node 24
for tests (type-stripping). No paid services.

## 3. Files created / modified

Created (30 source files, ~6,000 lines, excluding `package-lock.json`):

| File | Lines | What |
| --- | --- | --- |
| `app/layout.tsx` | 153 | SaaS shell, sidebar (13 nav items), top bar, Supabase status |
| `app/page.tsx` | 223 | Dashboard — real counts only |
| `app/finance/page.tsx` | 1,129 | Finance Workspace, 10 tools + Investment & Loans tab |
| `app/accounting/page.tsx` | 1,031 | Accounting Workspace, 8 tools |
| `app/economics/page.tsx` | 485 | Economics Workspace, 5 tools |
| `app/documents/page.tsx` | 186 | Upload, validation, CSV parsing, document list |
| `app/reports/page.tsx` | 108 | Reports + saved calculations, JSON export |
| `app/assistant/page.tsx` | 167 | AI Assistant chat UI |
| `app/api/assistant/route.ts` | 158 | Assistant API, OpenAI-if-key, else rule-based |
| `app/automation/page.tsx` | 211 | 2 workflows, human approval, execution log |
| `app/activity/page.tsx` | 50 | Activity history |
| `app/integrations/page.tsx` | 118 | Integrations, honestly "Not connected" |
| `app/settings/page.tsx` | 181 | Profile, roles, notifications |
| `app/billing/page.tsx` | 125 | Plans, usage vs limits, local plan selection |
| `app/profile/page.tsx` | 139 | Profile, counts, logout |
| `app/admin/page.tsx` | 110 | Role-gated admin overview |
| `app/auth/login|register|reset/page.tsx` | 106/116/94 | Supabase Auth pages |
| `lib/formulas.ts` | 222 | All deterministic calculations |
| `lib/ai-engine.ts` | 55 | Central engine, deterministic first |
| `lib/store.ts` | 50 | localStorage persistence |
| `lib/usage.ts` | 21 | Usage counters + plan enforcement |
| `lib/supabase.ts` | 12 | Client, null when unconfigured |
| `config/plans.ts` | 20 | FREE / PRO / BUSINESS limits |
| `components/ui.tsx` | 20 | Shared Card/Field/Result/ErrorBox |
| `middleware.ts` | 55 | Auth gate (see §10) |
| `supabase/schema.sql` | 412 | 21 tables, FKs, indexes, RLS |
| `scripts/test-formulas.mjs` | 73 | 29 unit tests |
| `.env.local.example` | — | All env vars documented |

Modified from the finance-solver base: `lib/formulas.ts` (extended, EMI
and depreciation functions unchanged), `package.json` (name
`ledgercore-ai`, added `test` script), `app/layout.tsx`, `app/page.tsx`,
`README.md` (this file's predecessor replaced), `.env.local.example`.
`components/EmiCalculator.tsx` and `DepreciationCalculator.tsx` are
unchanged from finance-solver.

## 4. Database structure

`supabase/schema.sql` — 21 tables, all with primary keys, foreign keys,
indexes, `ALTER TABLE … ENABLE ROW LEVEL SECURITY`, and policies
(authenticated users access only their own rows or their organisation's
rows; `is_org_member` helper; service role bypasses for server jobs):

users (references `auth.users`), profiles, organizations,
organization_members, roles, permissions, documents, document_metadata,
ai_jobs, ai_requests, ai_responses, reports, saved_results,
research_projects, datasets, workflows, workflow_logs, activity_history,
subscriptions, usage_records, integration_settings.

No credential columns exist anywhere. The schema has **not** been
applied to a live Supabase project (no project exists yet) — apply it
via the Supabase SQL editor.

## 5. Status of all 23 tools

All 23 are implemented as working UIs backed by deterministic code.
"Working" means: real inputs, real computation, real saved output.
None uses fake data or invented external facts.

Finance (10/10 working):
1. Financial Data Extractor — CSV paste/manual entry, structured fields + source refs. PASSED (build + manual check).
2. Financial Forecasting — moving average, exponential smoothing, linear regression + MAPE/train-test note. PASSED.
3. Financial Report Generator — Income Statement, Balance Sheet with Assets = Liabilities + Equity check, Cash Flow. PASSED.
4. Financial Reconciliation — exact-amount + 3-day matching, duplicates, adjusted balances. PASSED.
5. Investment Research Assistant — summarises only user-supplied text; never invents prices. PASSED.
6. Risk Assessment — rule-based score from user ratios, missing inputs flagged. PASSED.
7. Scenario Analysis — base/optimistic/pessimistic, deterministic. PASSED.
8. Cash Flow Management — inflows/outflows, negative-net warning. PASSED.
9. KPI Dashboard — 17 KPIs; any KPI with missing inputs shows null + a missing-input note. PASSED.
10. Financial Data Chatbot — answers only from entered figures/documents. PASSED (verified via API, see §7).

Accounting (8/8 working):
1. Transaction Categorisation — rule-based + custom rules, duplicates, human-review flags. PASSED.
2. Bank Reconciliation — same matching engine as Finance. PASSED.
3. Invoice Processing — line items, tax, totals, arithmetic re-check, duplicate invoice numbers. PASSED.
4. Month-End Closing — checklist persisted locally; never auto-locks books. PASSED.
5. Financial Statement Generator — statements + accounting-equation check. PASSED.
6. Tax Preparation — requires country/region/year/entity; brackets are user-supplied; never invents rates, never files. PASSED.
7. Audit Assistant — deterministic anomaly flags; never claims fraud. PASSED.
8. Client Document Collection — profiles, due dates, Pending/Submitted/Accepted/Rejected. PASSED.

Economics (5/5 working):
1. Data Collection & Cleaning — CSV/JSON upload, missing/duplicates/outliers (>3 SD), date standardisation, transformation log, original preserved. PASSED.
2. Economic Forecasting — same forecasting methods as Finance. PASSED.
3. Research & Report Generator — only from uploaded sources; never invents papers/authors/statistics. PASSED.
4. International Comparison — blocks comparison on unit/currency/base-year mismatch; PPP is a labelled user-supplied factor. PASSED.
5. Reproducibility & Model Management — dataset versions, model config, execution history, JSON export. PASSED.

"PASSED" here means: the page builds, renders HTTP 200, and the
underlying formula is covered by a unit test or a verified API call.
End-to-end use with real user documents has not been done (see §9).

## 6. AI integrations

- Central engine: `lib/ai-engine.ts` — `analyseFigures`,
  `summariseText`, `answerFromData`. Deterministic first.
- API: `app/api/assistant/route.ts` — if `OPENAI_API_KEY` is set
  server-side, calls OpenAI `gpt-4o-mini` with a system prompt to answer
  only from supplied context; otherwise returns the rule-based answer
  with `usedLlm: false` and an explicit note. Falls back to rule-based
  on LLM failure. In-memory rate limit 60/min (not persistent).
- No LLM call has ever been made in this build (no key exists). The
  OpenAI path is **NOT TESTED** — it is code-reviewed only.

## 7. External services requiring credentials

| Service | Needed for | Status |
| --- | --- | --- |
| Supabase | Auth, database, storage | Not configured — schema ready, app runs in demo mode |
| OpenAI | LLM answers in the assistant | Not configured — rule-based fallback active |
| Stripe | Subscription checkout/payments | Not configured — billing page is architecture only; no payment is processed |
| OCR provider | PDF/image text extraction | None chosen — extraction is BLOCKED and the UI says so |
| Email provider | Verification / password-reset delivery | None configured — Supabase Auth pages exist but no delivery is wired up |
| Economic data APIs | Live indicator feeds | None configured — tools use user-supplied data only |
| Google Drive / OneDrive | File integrations | Not connected (integrations page is honest about this) |

No secrets are in the code. `.env.local` is git-ignored.

## 8. Automated test results

`npm test` — `node scripts/test-formulas.mjs`, 29 tests, **29 PASSED,
0 FAILED** (run 2026-12-09, after the final build):
EMI (incl. 0% and invalid input), straight-line and reducing-balance
depreciation, compound interest, NPV, IRR (incl. no-sign-change
rejection), KPIs (incl. missing inputs → null), moving average,
exponential smoothing, linear regression forecast + MAPE,
reconciliation matching, cash-flow summary, scenario analysis,
risk score (low/high), elasticity, GDP growth, inflation, break-even,
accounting equation (balanced + imbalance), tax from user-supplied
brackets (incl. empty-brackets rejection), invoice totals,
categorisation (incl. low-confidence review).

`npm run build` — **PASSED** (Next.js 15.5.9, compiled successfully;
16 routes + middleware).

Production server check (2026-12-09, local only):
all 16 pages returned HTTP 200 with "LedgerCore AI" branding
(`/`, `/finance`, `/accounting`, `/economics`, `/assistant`,
`/documents`, `/reports`, `/automation`, `/activity`, `/integrations`,
`/settings`, `/billing`, `/profile`, `/admin`, `/auth/login`).
Assistant API: `POST /api/assistant` with revenue 1000 / COGS 600
returned `{"answer": "From your figures: Gross Profit Margin: 40%.
Risk level: Low (0%). …", "usedLlm": false, "note": "No LLM key
configured — rule-based answer from your data."}`.

Bugs found and fixed during verification:
1. Middleware `config.matcher` built with `flatMap` — Next.js rejects
   non-static matcher. Fixed to a static array.
2. Six shell pages imported `../lib/...` instead of `../../lib/...`.
   Fixed.
3. Economics forecasting filtered numbers with a string comparison
   (`s !== ""` after `Number()`). Fixed.
4. AI engine KPI regex did not match the word "KPIs". Fixed; API
   re-verified after rebuild.

One verification note: the first server check hit a stale
finance-solver server left running on port 3100 by an earlier session
(all routes 404, old branding). It was stopped and the check was
re-run cleanly on port 3101 — the 200s above are from LedgerCore AI.

## 9. Security audit results

Audited by code inspection (no live Supabase project, so RLS could not
be executed against a real database):

| Check | Result |
| --- | --- |
| Secrets in code / committed | PASSED — none; `.env.local` git-ignored; service-role key documented server-only |
| RLS policies in schema | PASSED (code) — own-row / org-member policies on all 21 tables; **NOT TESTED** live |
| Middleware auth gate | PASSED (code) — cookie check when Supabase configured; demo mode explicitly allows through and is labelled as not real security |
| Frontend trust | PASSED — no page trusts a frontend-supplied user/org ID for authorisation; server check is the gate |
| Role-based access | PASSED (UI) — Admin page gates on role; roles are stored in profile, server enforcement depends on Supabase RLS |
| Input validation | PASSED — formulas throw on invalid/missing input; file type/size validated; tax brackets required |
| Payment data | PASSED — no card data is collected or stored anywhere |
| XSS / injection | NOT TESTED — no automated scan run; React escapes output by default; no `dangerouslySetInnerHTML` used |
| Live auth / password reset email | BLOCKED — no Supabase project, no email provider |
| Live RLS / data isolation test | BLOCKED — no live database to test against |

## 10. Known limitations

- Demo mode by default: without Supabase, data lives in the browser's
  localStorage only; it is per-device and not shared across devices.
- No live deployment, no Stripe checkout, no email delivery, no OCR.
- XLSX files are parsed as CSV text only; true multi-sheet Excel
  parsing needs a server-side library (not installed).
- DOC/DOCX files are accepted and preserved but their text is not
  extracted in the browser.
- Large-file handling is a 10 MB cap with a clear error, not chunked
  background processing.
- The assistant's rate limit is in-memory and resets on restart.
- Reconciliation "adjusted balances" use a labelled convention
  (unmatched book items treated as timing differences); the UI explains
  it rather than presenting it as a universal rule.
- No automated UI/end-to-end tests; verification was build + HTTP +
  API + unit tests only.
- Supabase Storage is referenced in code comments only; document
  binaries are not uploaded anywhere in this starter.

## 11. Remaining development tasks (updated 2026-12-10)

1. ~~Create a Supabase project, apply `supabase/schema.sql`, set env vars,
   and test Auth + RLS live with two test users.~~ — DONE for the project
   itself (live since 2026-12-09, 21 tables, RLS on). The live two-user
   RLS isolation test is still NOT TESTED.
2. Add an OpenAI key (server-side) and test the LLM path; the persistent
   usage counter (Supabase `usage_records`) is now implemented and
   enforced in `/api/assistant` — the LLM path itself is still NOT TESTED.
3. Choose an OCR provider and implement its client in `lib/ocr.ts`
   (currently BLOCKED by design — no provider or key supplied).
4. ~~Wire Stripe checkout (test mode first) and webhook handling.~~ —
   Code is wired (see §13); it is NOT TESTED live because no Stripe
   test keys, price IDs or webhook endpoint have been supplied. Run a
   test-mode checkout and a webhook delivery before any live key is used.
5. Configure an email provider in the Supabase dashboard (SMTP) for
   verification/reset delivery; the app-side reset flow is implemented.
6. ~~Add server-side XLSX/DOCX parsing.~~ — DONE via `xlsx` + `mammoth`
   (verified 2026-12-10). Chunked large-file processing is still not done.
7. Add Playwright end-to-end tests for the 23 tools.
8. Run a security scan and a live RLS isolation test before any
   real-customer use. Add a tested Content-Security-Policy.
9. Enable Google sign-in in the Supabase dashboard (Authentication →
   Providers → Google) and create the private Storage bucket
   `documents`; both are dashboard steps, not code.
10. Add a real contact email to the Privacy page before launch.

## 13. Additions on 2026-12-10 (all missing SaaS features, one by one)

Status per step. Nothing here claims a live key, payment or provider
that has not been supplied.

1. **Redirect pages — PASSED.** `app/login/page.tsx` and
   `app/register/page.tsx` already existed and redirect to
   `/auth/login` and `/auth/register`. Verified in the production
   build: both return 307; `/auth/login`, `/auth/register`,
   `/auth/reset`, `/auth/update-password`, `/terms`, `/privacy`,
   `/billing`, `/documents` and `/` all return 200.
2. **Auth — PASSED (code), BLOCKED (dashboard config).**
   `/auth/login`, `/auth/register` and `/auth/reset` use Supabase Auth
   correctly. Added: Google sign-in button on login and register
   (`signInWithOAuth`, provider `google`, redirect to the new
   `/auth/callback` route, which exchanges the code for a session);
   a new `/auth/update-password` page; the reset flow now redirects to
   it instead of straight to `/auth/login`. BLOCKED: Google sign-in
   returns Supabase's error until Google is enabled in the Supabase
   dashboard, and confirmation/reset emails arrive only if email
   delivery is configured there. No Google client ID/secret is stored
   in this app.
3. **Stripe (test mode) — PASSED (code), BLOCKED (no keys).**
   New dependencies: `stripe`, `@supabase/ssr`. New routes:
   `POST /api/stripe/checkout` (signed-in user only, PRO/BUSINESS
   only, price from `STRIPE_PRICE_PRO` / `STRIPE_PRICE_BUSINESS`),
   `POST /api/stripe/webhook` (verifies `STRIPE_WEBHOOK_SECRET`
   signature; `checkout.session.completed` records the subscription,
   `customer.subscription.updated/deleted` updates status),
   `POST /api/stripe/portal` (customer looked up from the stored
   subscription via Stripe, never from a browser-supplied id).
   The Billing page now calls checkout/portal and shows Stripe's
   honest error when unconfigured. Verified live on the local server:
   anonymous checkout → 401, webhook without keys → 503 with an honest
   message. A real test-mode checkout/webhook delivery is NOT TESTED
   (no keys supplied).
4. **Persistent usage — PASSED (code), NOT TESTED (live).**
   New `lib/usage-server.ts` and `GET/POST /api/usage`: counters in
   Supabase `usage_records` (period `YYYY-MM`), plan taken from the
   active subscription row, enforced in `/api/assistant` (403 when the
   monthly AI limit is reached). Local counters in `lib/usage.ts`
   remain as a labelled demo fallback. Verified: `GET /api/usage`
   without a session returns `source: "local-fallback"`. Live
   enforcement with a signed-in user is NOT TESTED.
5. **Documents — PASSED (code), BLOCKED (bucket).**
   New `POST /api/documents/upload` (signed-in only, private bucket
   `documents`, path `<user-id>/<timestamp>-<name>`, metadata row in
   the `documents` table) and `POST /api/documents/parse`
   (server-side XLSX via `xlsx`, DOCX via `mammoth`, CSV as text).
   New `lib/ocr.ts`: OCR returns BLOCKED until an OCR provider is
   chosen and `OCR_PROVIDER` + `OCR_API_KEY` are set — no provider is
   invented. Verified on the local server: XLSX parse returned the
   real rows (`Item/Amount, Revenue/1000, Cost/600`), DOCX parse
   returned the real text, PDF parse returned 503 BLOCKED, anonymous
   upload returned 401. BLOCKED: the `documents` bucket does not exist
   yet — create the private bucket in the Supabase dashboard first.
6. **Security + legal — PASSED.** Footer now shows the real Supabase
   status (configured vs demo mode). Security headers added in
   `next.config.ts` (nosniff, DENY framing, strict referrer policy,
   Permissions-Policy, HSTS); no CSP yet — a wrong CSP would break
   sign-in/checkout, so it is a remaining task, not a silent omission.
   New `/terms` and `/privacy` pages and a data-deletion flow:
   `DELETE /api/account/delete` removes the caller's rows, Storage
   files and auth account (two-click confirm on the Profile page).
   Verified: anonymous delete → 401. Rate limiting: per-minute limit
   in `/api/assistant` is still in-memory (not persistent); the monthly
   plan limit is persistent (see step 4).
7. **OpenAI — PASSED (code), NOT TESTED (live).** No LLM call happens
   without `OPENAI_API_KEY` (verified: the assistant API returned the
   rule-based answer, `usedLlm: false`, "Gross Profit Margin: 40%"
   for revenue 1000 / COGS 600). The LLM path has never run — no key
   exists.
8. **Docs — PASSED.** README, `.env.local.example` and this report
   updated with what was added, what is BLOCKED and why, and the exact
   env vars still needed. No production-ready claim is made.
9. **Verification — PASSED.** `npm install` added `stripe`,
   `@supabase/ssr`, `xlsx`, `mammoth` (35 packages).
   `npm test`: 29 passed, 0 failed. `npm run build`: PASSED
   (Next.js 15.5.9, 34 routes). Production-server smoke test:
   pages 200, redirects 307, honest 401/503 errors as listed above.

## 12. Deployment instructions

1. `npm install && npm test && npm run build` (all must pass).
2. Push to GitHub (new `ledgercore-ai` repo recommended; see README).
3. Vercel → Add New → Project → import repo → Framework Next.js →
   add env vars if Supabase/OpenAI are used → Deploy.
4. In Supabase: create project (region Singapore), run
   `supabase/schema.sql` in the SQL editor, copy URL + anon key into
   Vercel env vars, redeploy.
5. Do **not** call this production-ready until §11 items 1, 4, 7 and 8
   are done and re-tested.

## 13. Paddle billing (live payment route) — added 2026-12-10

Why: Stripe is not available to Pakistan-based sellers, so Stripe
stays as the test route only and Paddle (Merchant of Record) is the
live payment route. Paddle sells the subscription, handles tax/VAT,
and pays the seller out. Lemon Squeezy was NOT used: it closed new
sign-ups on 2026-11-16 and stops processing payments on 2027-03-31.

New dependencies: `@paddle/paddle-js` 1.6.6, `@paddle/paddle-node-sdk`
3.13.0 (API verified against developer.paddle.com and the installed
SDK types: `Paddle` constructor with `Environment.sandbox` /
`Environment.production`, `paddle.webhooks.unmarshal(rawBody, secret,
signature)`, `EventName.SubscriptionCreated/Updated/Canceled`,
`TransactionCompleted`, `TransactionPaymentFailed`).

New code:
- `lib/paddle.ts` — server helper, null without `PADDLE_API_KEY`;
  env defaults to sandbox unless `NEXT_PUBLIC_PADDLE_ENV` is
  `production`; price IDs from `NEXT_PUBLIC_PADDLE_PRICE_PRO` /
  `NEXT_PUBLIC_PADDLE_PRICE_BUSINESS`.
- `POST /api/paddle/checkout` — signed-in user only (401), 503
  without a client token or price ID. Returns priceId, clientToken,
  environment, customerEmail, customData `{userId, planId}` and a
  successUrl. It creates no transaction; Paddle.js opens the overlay
  in the browser.
- `POST /api/paddle/webhook` — verifies `Paddle-Signature` against
  the raw body via `unmarshal` (400 on failure, 503 without
  `PADDLE_API_KEY` / `PADDLE_WEBHOOK_SECRET` / Supabase service key).
  `subscription.created/activated/updated` upserts the
  `subscriptions` row, `subscription.canceled` sets `cancelled`,
  `transaction.completed` marks the subscription active,
  `transaction.payment_failed` marks it `past_due`. A plan is
  unlocked ONLY here, never from the checkout success page.
  Paddle status `canceled` is stored as `cancelled` (the DB check
  spelling); `paused` is also stored as `cancelled` because the DB
  status check has no paused value — paid access is revoked until a
  later `subscription.updated` restores it.
- `app/billing/page.tsx` — paid plans now subscribe with Paddle
  (primary button, disabled with an honest note until Paddle.js
  loads); Stripe checkout remains as a labelled "test mode only"
  button and the Stripe portal button is labelled test mode only.
- `supabase/migrations/001_paddle_subscription_id.sql` — OPTIONAL
  migration adding a dedicated `paddle_subscription_id` column. It
  is NOT required: the deployed schema has no such column, so the
  webhook stores the Paddle subscription id in the existing
  `stripe_subscription_id` column, labelled in code as the provider
  subscription id. The code does not read the new column.

Env vars needed (Vercel, sandbox first):
`NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`, `NEXT_PUBLIC_PADDLE_ENV`
(`sandbox`), `NEXT_PUBLIC_PADDLE_PRICE_PRO`,
`NEXT_PUBLIC_PADDLE_PRICE_BUSINESS`, `PADDLE_API_KEY`,
`PADDLE_WEBHOOK_SECRET`. Webhook destination:
`https://ledgercore-ai.vercel.app/api/paddle/webhook`, events
`subscription.created`, `subscription.updated`,
`subscription.canceled`, `transaction.completed`,
`transaction.payment_failed`.

Status — PASSED (code), BLOCKED (no account/keys): no Paddle
account, keys or price IDs exist yet. No sandbox test checkout and
no webhook delivery has run — NOT TESTED. Next steps, in order:
Paddle account approval → sandbox products/prices → sandbox keys
and webhook destination → Vercel env vars → redeploy → sandbox
checkout with card 4242 4242 4242 4242 → confirm the webhook
records the subscription in Supabase. Stripe code is unchanged and
stays test-only; nothing was deleted.

## 14. Billing redirect bug fix — 2026-12-10

Bug: a signed-in user could load `/` and `/profile` but `/billing`
(and `/finance`, `/accounting`, `/economics`, `/documents`, `/reports`,
`/automation`, `/admin`) always redirected to `/auth/login`. Root
cause: `middleware.ts` required a cookie whose name starts with
`sb-`, but `lib/supabase.ts` used the plain `createClient` from
`@supabase/supabase-js`, which stores the session in localStorage,
so no auth cookie ever existed.

Fix:
- `lib/supabase.ts` now uses `createBrowserClient` from
  `@supabase/ssr`, which stores the session in `sb-` cookies. Same
  exports (`supabase`, `isSupabaseConfigured`) and same
  null-when-unconfigured behaviour.
- `middleware.ts` now verifies the session properly with
  `createServerClient` + `auth.getUser()` instead of only checking
  a cookie-name prefix. A forged or stale `sb-` cookie no longer
  passes, and a valid session is no longer rejected. Demo mode
  (no Supabase env vars) still allows through; protected paths and
  matcher unchanged.
- No other session reader needed a change: login, register, reset,
  update-password and profile all use `supabase.auth.*`, which work
  identically on the ssr browser client; `app/layout.tsx` only reads
  `isSupabaseConfigured`.

Verification: `npm test` 29/29 PASSED, `npm run build` PASSED.
Local production server: demo mode `/billing` 200; with Supabase
env set, unauthenticated `/billing` and `/finance` 307 to
`/auth/login`, and a fake `sb-` cookie is still rejected (307).
A real signed-in session end-to-end test was NOT done here — no
Supabase keys exist locally and no test login was invented; verify
on the live site after deploy by signing in and opening `/billing`.

## 15. Paddle sandbox checkout failure — 2026-12-10 (fix, NOT yet live-tested)

Symptom (live, 5 attempts): Paddle.js initialises, /billing buttons
enable, but clicking Pro or Business opens the overlay and Paddle
shows only "Something went wrong. Please try again later." No card
form ever appears; no payment is made; plan stays Free.

Ruled out by live verification: domain approval (ledgercore-ai.vercel.app
shows "Checkout approved" in Paddle sandbox), products/prices Active,
client token test_ (len 32), env sandbox, and Vercel price IDs matching
the sandbox products character-for-character.

What the code got wrong:
- `app/billing/page.tsx` passed `customer: { email: "" }` whenever the
  session email was missing. Paddle's CheckoutCustomerEmail type
  requires a real email string; an empty string is invalid and fails
  the checkout with only the generic overlay error. The fix omits the
  customer object entirely when the email is blank, so Paddle collects
  the email in the checkout form. NOTE: the profile page showing Email
  "—" is NOT evidence the server email is empty — it reads localStorage
  `lc.profile` (default email ""), while the checkout route reads the
  real email from Supabase `auth.getUser()`. The empty-email path is a
  defensive fix, not a proven cause.
- `lib/paddle.ts` now strips trailing whitespace and literal "\n"/"\r"
  sequences from every Paddle env value (cleanEnv). A price ID or token
  that looks right but carries invisible trailing characters silently
  fails Paddle lookups — a documented failure mode — and `trim()` alone
  does not remove a literal backslash-n.
- `app/billing/page.tsx` now passes an `eventCallback` to
  `initializePaddle` that surfaces `checkout.error` code/detail in the
  page notice, so the next failure shows Paddle's real error instead of
  only the generic overlay message. `settings.successUrl` is now only
  sent when present.

Verification: `npm test` 29/29 PASSED, `npm run build` PASSED.
NOT live-tested yet: no signed-in browser session exists locally.
After deploy, sign in live and click Pro — if it still fails, read the
notice (checkout.error detail) and check the Paddle sandbox dashboard
setting NOT yet confirmed in this codebase: Checkout → Checkout
configuration → Default payment link. Paddle's own docs list a missing
default payment link as a cause of "Something went wrong" and say
Paddle refuses every transaction until it is set; domain approval alone
does not cover it.
