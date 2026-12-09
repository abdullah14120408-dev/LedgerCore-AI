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
  rule-based from your data.
- **Documents** — drag-and-drop upload (PDF, JPG, PNG, WEBP, DOC, DOCX,
  XLS, XLSX, CSV; max 10 MB per file), CSV parsing in the browser.
  PDF/image text extraction (OCR) is **BLOCKED** without a server OCR key
  — the app says so instead of pretending.
- **Automation Center** — workflows (document → extraction → KPI →
  report; invoice → extraction → validation → review) with human
  approval before the final step.
- **SaaS** — FREE / PRO / BUSINESS plans in `config/plans.ts`, usage
  limits enforced in `lib/usage.ts`, billing architecture (Stripe
  checkout is **not** wired up — no payment is processed), organisation
  roles (Individual, Org Owner, Admin, Team Member), settings, admin
  overview, integrations page (all honestly "Not connected").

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
| `OPENAI_API_KEY` | Optional | Server only. Without it the assistant is rule-based and says so. |
| `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Optional | Checkout is not wired up yet; do not expect payments. |

`.env.local` is git-ignored. Never commit secrets.

## Database

Apply `supabase/schema.sql` in the Supabase SQL editor. It creates 20
tables (profiles, organizations, documents, ai_jobs, reports,
subscriptions, usage_records, …) with relationships, indexes and
row-level security. See `IMPLEMENTATION_REPORT.md` for the full structure.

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

- No live deployment, no Stripe payments, no email delivery and no OCR
  are wired up in this starter. Each of those needs credentials and is
  marked BLOCKED / NOT TESTED in `IMPLEMENTATION_REPORT.md`.
- Auth works only when Supabase is configured; otherwise the app runs
  in demo mode and protected routes are not enforced server-side.
- The assistant's in-memory API rate limit is not persistent.
- See `IMPLEMENTATION_REPORT.md` for the full audit, test results and
  remaining tasks.
