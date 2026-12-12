# LedgerCore AI

An AI-powered SaaS starter for finance, accounting and economics
professionals. Real working tools — not a mockup: every calculation is
deterministic code in `lib/formulas.ts`, every record the user creates is
stored (locally, and in Supabase when configured), and the AI Assistant
answers only from the user's own data unless a server-side LLM key is set.

Built on the `finance-solver` starter (EMI + Depreciation calculators),
extended into a full SaaS shell with 23 tools across three workspaces.

## What is inside

- **Dashboard** — real counts from your own saved calculations, documents,
  reports and activity. No fake statistics.
- **Finance Workspace (10 tools)** — Data Extractor, Forecasting, Report
  Generator, Reconciliation, Investment Research Assistant, Risk
  Assessment, Scenario Analysis, Cash Flow Management, KPI Dashboard,
  Financial Data Chatbot, plus an Investment & Loans tab (EMI, NPV, IRR,
  compound interest).
- **Accounting Workspace (8 tools)** — Transaction Categorisation, Bank
  Reconciliation, Invoice Processing, Month-End Closing, Financial
  Statement Generator, Tax Preparation, Audit Assistant, Client Document
  Collection.
- **Economics Workspace (5 tools)** — Data Collection & Cleaning, Economic
  Forecasting, Research & Report Generator, International Comparison,
  Reproducibility & Model Management.
- **AI Assistant** — central engine in `lib/ai-engine.ts`. Deterministic
  analysis first; an LLM is used only when `OPENAI_API_KEY` is set
  server-side. Without it the assistant says so and answers
  rule-based from your data. AI requests are counted against the plan
  in Supabase `usage_records` when signed in.
- **Documents** — drag-and-drop upload (PDF, JPG, PNG, WEBP, DOC, DOCX,
  XLS, XLSX, CSV; max 10 MB per file). XLSX/XLS and DOCX are parsed
  server-side (`/api/documents/parse`, libraries `xlsx` and `mammoth`);
  CSV is parsed in the browser. Signed-in uploads are also stored in
  the private Supabase Storage bucket `documents` (create it first).
  PDF/image text extraction (OCR) is **BLOCKED** without a server OCR
  provider — the app says so instead of pretending.
- **Automation Center** — workflows (document → extraction → KPI →
  report; invoice → extraction → validation → review) with human
  approval before the final step.
- **Auth** — Supabase Auth: email/password sign-up, log-in, password
  reset (via `/auth/reset` → `/auth/update-password`), email
  confirmation (sent by Supabase when enabled in its dashboard), and a
  Google sign-in button (works only after Google is enabled in the
  Supabase dashboard, Authentication → Providers → Google). Short URLs
  `/login` and `/register` redirect to `/auth/login` and `/auth/register`.
- **SaaS** — FREE / PRO / BUSINESS plans in `config/plans.ts`, usage
  limits enforced in `lib/usage.ts` (local) and `lib/usage-server.ts`
  (Supabase `usage_records`, enforced in `/api/assistant`). **Paddle
  is the live payment route** (Merchant of Record — it sells the
  subscription and handles tax/VAT, which matters because Stripe is
  not available to Pakistan-based sellers): Paddle Checkout
  (`/api/paddle/checkout` + Paddle.js overlay) and a signature-verified
  webhook (`/api/paddle/webhook`) that unlocks plans only on verified
  events. Stripe Checkout, webhook and customer portal are kept in
  test mode only (`/api/stripe/*`) and do nothing until Stripe test
  keys and price IDs are set — without them they return an honest
  error and no payment is processed. Organisation roles (Individual,
  Org Owner, Admin, Team Member), settings, admin overview,
  integrations page (all honestly "Not connected").
- **Security & legal** — security headers in `next.config.ts`,
  `/terms` and `/privacy` pages, and account/data deletion from the
  User Profile page (deletes the user's database rows, Storage files
  and auth account). The footer shows the real Supabase status instead
  of a static demo-mode line.

## Run it locally

```bash
npm install
npm test        # 29 formula unit tests
npm run dev     # http://localhost:3000
```

## Environment variables

Copy `.env.local.example` to `.env.local`. The app runs fully in demo
mode without any keys; Supabase and the LLM only add persistence and
LLM answers.

| Variable | Required? | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Optional | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Optional | Supabase anon key (browser-safe) |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional | **Server only. Never in the browser, never committed.** |
| `OPENAI_API_KEY` | Optional | Server only. Without it the assistant is rule-based and says so. No LLM call is ever made without it. |
| `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`, `NEXT_PUBLIC_PADDLE_ENV` | Optional | Paddle client token (browser-safe) and `sandbox` or `production`. Paddle checkout does nothing until these are set. |
| `NEXT_PUBLIC_PADDLE_PRICE_PRO`, `NEXT_PUBLIC_PADDLE_PRICE_BUSINESS` | Optional | Paddle price IDs (`pri_...`) for the PRO ($19) and BUSINESS ($49) plans, created in the Paddle dashboard (sandbox first). |
| `PADDLE_API_KEY` | Optional | **Server only.** Paddle API key, needed for webhook verification. |
| `PADDLE_WEBHOOK_SECRET` | Optional | **Server only.** From the Paddle webhook destination (`/api/paddle/webhook`). Required for the webhook to accept events. |
| `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Optional | Test-mode keys only — Stripe is the test route, not the live route. Checkout/webhook/portal are wired but return an honest error until these are set. |
| `STRIPE_WEBHOOK_SECRET` | Optional | From the Stripe webhook endpoint (test mode). Required for the webhook to accept events. |
| `STRIPE_PRICE_PRO`, `STRIPE_PRICE_BUSINESS` | Optional | Price IDs for the PRO ($19) and BUSINESS ($49) plans, created in the Stripe dashboard (test mode). |
| `OCR_PROVIDER`, `OCR_API_KEY` | Optional | Server only. No OCR provider is chosen yet — until one is, PDF/image extraction stays BLOCKED. |

Email confirmation and password-reset delivery are configured in the
Supabase dashboard (Authentication → Email Templates, and SMTP under
Providers → Email), not with an app key. Google sign-in is enabled in
the Supabase dashboard (Authentication → Providers → Google).

`.env.local` is git-ignored. Never commit secrets.

## Database

Apply `supabase/schema.sql` in the Supabase SQL editor. It creates 21
tables (profiles, organizations, documents, ai_jobs, reports,
subscriptions, usage_records, …) with relationships, indexes and
row-level security. Also create a private Storage bucket named
`documents` (Storage → New bucket) before file uploads will succeed.
See `IMPLEMENTATION_REPORT.md` for the full structure.

## GitHub

```bash
git init
git add .
git commit -m "LedgerCore AI starter"
git branch -M main
git remote add origin https://github.com/TUMHARA-USERNAME/ledgercore-ai.git
git push -u origin main
```

(Use a new `ledgercore-ai` repository, or push into the existing
`finance-solver` repo — the code is a superset of it.)

## Vercel

1. Vercel.com → Add New → Project → import the repository.
2. Framework Preset: Next.js (auto-detected).
3. Add the environment variables from `.env.local.example` if you use
   Supabase / OpenAI (optional).
4. Deploy. Every later GitHub push auto-deploys.

## Honest limitations

- **Paddle (live route) is wired but NOT configured and NOT TESTED:**
  no Paddle account, keys or price IDs exist yet, so Paddle checkout
  returns an honest error and no payment is processed. A Paddle
  sandbox test checkout + webhook delivery has never run — that is
  **NOT TESTED** until a sandbox account is approved, sandbox keys
  and PRO/BUSINESS price IDs are set in Vercel, the webhook
  destination is created, and a sandbox checkout (card
  4242 4242 4242 4242) is run. The Paddle subscription id is stored in
  the `subscriptions.stripe_subscription_id` column (labelled in code
  as the provider subscription id) because the deployed schema has no
  `paddle_subscription_id` column; an optional migration adding one
  is in `supabase/migrations/001_paddle_subscription_id.sql` — it is
  NOT required and the code does not read that column yet.
- Stripe is wired in test mode only and is **not configured**: no Stripe
  keys or price IDs have been supplied, so checkout returns an honest
  error and no payment is processed. The webhook has never received a
  real Stripe event — that is **NOT TESTED** until test-mode keys, a
  webhook endpoint and a test checkout are run. Stripe is the test
  route only: it is not available to Pakistan-based sellers, so it
  must not be used as the live payment route.
- PDF/image extraction works without any OCR key: text PDFs are parsed
  with visual-layout reconstruction, scanned PDFs and images are OCR'd
  in the browser (tesseract.js). Excel (all sheets), Word, CSV/TSV/TXT
  up to 25 MB are read in the browser; narrative cases (e.g. bank
  reconciliation prose) are parsed into the matching tool.
- Results export as PDF, Excel, CSV or print from every workspace and
  from Reports & Saved History. Saved calculations sync to Supabase
  `saved_results` when signed in (browser-only otherwise, labelled).
  Every tool has a clearly labelled "Try a sample" document.
- Email delivery depends on Supabase Auth settings in the dashboard;
  no app email provider is wired up.
- Auth works only when Supabase is configured; otherwise the app runs
  in demo mode and protected routes are not enforced server-side.
- Google sign-in is enabled in Supabase (provider configured and
  published 2026-12-11).
- The assistant's per-minute rate limit is in-memory and resets on
  restart (the monthly plan limit is persistent in Supabase).
- No Content-Security-Policy header is set yet (see
  `IMPLEMENTATION_REPORT.md` §13).
- RLS isolation has not been tested live with two users; run that test
  before any real-customer use.
- See `IMPLEMENTATION_REPORT.md` for the full audit, test results and
  remaining tasks. This is still a working starter, **not
  production-ready**.
