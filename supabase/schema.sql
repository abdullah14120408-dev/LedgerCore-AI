-- ============================================================================
-- LedgerCore AI — PostgreSQL schema for Supabase
-- ----------------------------------------------------------------------------
-- HOW TO APPLY: paste this file into the Supabase Dashboard SQL Editor
-- (Project -> SQL Editor -> New query) and run it. Do NOT run it against
-- any other database, and do NOT commit real keys alongside it.
--
-- RLS MUST BE ENABLED: every table below has Row Level Security enabled
-- with policies that let an authenticated user access only their own rows
-- (or their organisation's rows where noted). The service_role key bypasses
-- RLS by design — it is for server-side jobs only and must never be used
-- in the browser.
-- ============================================================================

-- Extensions ----------------------------------------------------------------
create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Auth / identity
-- ---------------------------------------------------------------------------

-- One row per Supabase Auth user. auth.users is managed by Supabase Auth;
-- this table only mirrors the id for foreign keys.
create table if not exists public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references public.users (id) on delete cascade,
  name text not null default '',
  email text not null default '',
  role text not null default 'Individual'
    check (role in ('Individual', 'Org Owner', 'Admin', 'Team Member')),
  organisation text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Organisations, roles and permissions
-- ---------------------------------------------------------------------------

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references public.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  role text not null default 'Team Member'
    check (role in ('Org Owner', 'Admin', 'Team Member')),
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  name text not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  role_id uuid not null references public.roles (id) on delete cascade,
  permission text not null,
  created_at timestamptz not null default now(),
  unique (role_id, permission)
);

-- ---------------------------------------------------------------------------
-- Documents
-- ---------------------------------------------------------------------------

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  organization_id uuid references public.organizations (id) on delete set null,
  name text not null,
  type text not null default '',
  size_bytes bigint not null default 0,
  status text not null default 'uploaded'
    check (status in ('uploaded', 'processing', 'processed', 'failed')),
  storage_path text,
  source_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.document_metadata (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  extracted_text text,
  page_count integer,
  language text,
  created_at timestamptz not null default now(),
  unique (document_id)
);

-- ---------------------------------------------------------------------------
-- AI jobs, requests and responses
-- ---------------------------------------------------------------------------

create table if not exists public.ai_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  document_id uuid references public.documents (id) on delete set null,
  kind text not null default 'assistant'
    check (kind in ('assistant', 'extraction', 'summary', 'kpi', 'workflow')),
  status text not null default 'queued'
    check (status in ('queued', 'running', 'awaiting_approval', 'done', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.ai_jobs (id) on delete set null,
  user_id uuid not null references public.users (id) on delete cascade,
  question text not null,
  context jsonb not null default '{}'::jsonb,
  used_llm boolean not null default false,
  model text,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_responses (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.ai_requests (id) on delete cascade,
  answer text not null,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Reports, saved results, research and datasets
-- ---------------------------------------------------------------------------

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  organization_id uuid references public.organizations (id) on delete set null,
  title text not null,
  kind text not null default 'general',
  summary text not null default '',
  content jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.saved_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  tool text not null,
  workspace text not null default '',
  title text not null,
  inputs jsonb not null default '{}'::jsonb,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.research_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  organization_id uuid references public.organizations (id) on delete set null,
  title text not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.datasets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.research_projects (id) on delete set null,
  user_id uuid not null references public.users (id) on delete cascade,
  name text not null,
  source text not null default '',
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Workflows and logs
-- ---------------------------------------------------------------------------

create table if not exists public.workflows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  organization_id uuid references public.organizations (id) on delete set null,
  name text not null,
  definition jsonb not null default '{}'::jsonb,
  status text not null default 'idle'
    check (status in ('idle', 'running', 'awaiting_approval', 'done', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workflow_logs (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references public.workflows (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  step text not null,
  message text not null default '',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Activity, subscriptions, usage and integrations
-- ---------------------------------------------------------------------------

create table if not exists public.activity_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  text text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  organization_id uuid references public.organizations (id) on delete set null,
  plan_id text not null default 'FREE'
    check (plan_id in ('FREE', 'PRO', 'BUSINESS')),
  stripe_subscription_id text,
  status text not null default 'active'
    check (status in ('active', 'past_due', 'cancelled', 'trialing')),
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.usage_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  kind text not null
    check (kind in ('aiRequests', 'documents', 'workflows')),
  period text not null, -- e.g. '2026-12'
  used integer not null default 0 check (used >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, kind, period)
);

create table if not exists public.integration_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  organization_id uuid references public.organizations (id) on delete set null,
  provider text not null, -- e.g. 'google-drive', 'onedrive', 'stripe', 'email'
  label text not null default '',
  notes text not null default '',
  connected boolean not null default false,
  -- Credentials are NEVER stored here. Only labels/notes and a connected flag.
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index if not exists idx_profiles_role on public.profiles (role);
create index if not exists idx_org_members_user on public.organization_members (user_id);
create index if not exists idx_org_members_org on public.organization_members (organization_id);
create index if not exists idx_documents_user on public.documents (user_id);
create index if not exists idx_documents_org on public.documents (organization_id);
create index if not exists idx_documents_created on public.documents (created_at desc);
create index if not exists idx_ai_jobs_user on public.ai_jobs (user_id);
create index if not exists idx_ai_requests_user on public.ai_requests (user_id);
create index if not exists idx_ai_requests_created on public.ai_requests (created_at desc);
create index if not exists idx_reports_user on public.reports (user_id);
create index if not exists idx_saved_results_user on public.saved_results (user_id);
create index if not exists idx_saved_results_tool on public.saved_results (tool);
create index if not exists idx_research_user on public.research_projects (user_id);
create index if not exists idx_datasets_project on public.datasets (project_id);
create index if not exists idx_workflows_user on public.workflows (user_id);
create index if not exists idx_workflow_logs_workflow on public.workflow_logs (workflow_id);
create index if not exists idx_activity_user_created on public.activity_history (user_id, created_at desc);
create index if not exists idx_subscriptions_user on public.subscriptions (user_id);
create index if not exists idx_usage_user_period on public.usage_records (user_id, period);
create index if not exists idx_integrations_user on public.integration_settings (user_id);

-- ---------------------------------------------------------------------------
-- Row Level Security — enable on every table, then add policies.
-- Authenticated users can only access their own rows, or rows belonging to
-- an organisation they are a member of. service_role bypasses RLS.
-- ---------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.documents enable row level security;
alter table public.document_metadata enable row level security;
alter table public.ai_jobs enable row level security;
alter table public.ai_requests enable row level security;
alter table public.ai_responses enable row level security;
alter table public.reports enable row level security;
alter table public.saved_results enable row level security;
alter table public.research_projects enable row level security;
alter table public.datasets enable row level security;
alter table public.workflows enable row level security;
alter table public.workflow_logs enable row level security;
alter table public.activity_history enable row level security;
alter table public.subscriptions enable row level security;
alter table public.usage_records enable row level security;
alter table public.integration_settings enable row level security;

-- Helper: is the current user a member of this organisation?
create or replace function public.is_org_member(org_id uuid)
returns boolean
language sql stable security definer
as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = org_id and user_id = auth.uid()
  );
$$;

-- Own-row policies (users / profiles / activity / usage / integrations /
-- saved_results / ai_requests / ai_jobs / datasets / subscriptions)
create policy "users own row" on public.users
  for all to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "profiles own row" on public.profiles
  for all to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "activity own rows" on public.activity_history
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "usage own rows" on public.usage_records
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "integrations own rows" on public.integration_settings
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "saved results own rows" on public.saved_results
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "ai jobs own rows" on public.ai_jobs
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "ai requests own rows" on public.ai_requests
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "datasets own rows" on public.datasets
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "subscriptions own rows" on public.subscriptions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ai_responses belong to the owner of their ai_request.
create policy "ai responses via own request" on public.ai_responses
  for all to authenticated using (
    exists (select 1 from public.ai_requests r where r.id = request_id and r.user_id = auth.uid())
  ) with check (
    exists (select 1 from public.ai_requests r where r.id = request_id and r.user_id = auth.uid())
  );

-- document_metadata belongs to the owner of its document.
create policy "document metadata via own document" on public.document_metadata
  for all to authenticated using (
    exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid())
  ) with check (
    exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid())
  );

-- Organisation-scoped tables: own rows, or rows of an organisation the
-- user belongs to (organisation_id null rows are owner-only).
create policy "organizations member rows" on public.organizations
  for all to authenticated using (
    owner_id = auth.uid() or public.is_org_member(id)
  ) with check (owner_id = auth.uid());
create policy "org members own org rows" on public.organization_members
  for all to authenticated using (
    user_id = auth.uid() or public.is_org_member(organization_id)
  ) with check (user_id = auth.uid());
create policy "roles member rows" on public.roles
  for select to authenticated using (
    organization_id is null or public.is_org_member(organization_id)
  );
create policy "permissions via member role" on public.permissions
  for select to authenticated using (
    exists (
      select 1 from public.roles r
      where r.id = role_id
        and (r.organization_id is null or public.is_org_member(r.organization_id))
    )
  );
create policy "documents own or org rows" on public.documents
  for all to authenticated using (
    user_id = auth.uid()
    or (organization_id is not null and public.is_org_member(organization_id))
  ) with check (user_id = auth.uid());
create policy "reports own or org rows" on public.reports
  for all to authenticated using (
    user_id = auth.uid()
    or (organization_id is not null and public.is_org_member(organization_id))
  ) with check (user_id = auth.uid());
create policy "research own or org rows" on public.research_projects
  for all to authenticated using (
    user_id = auth.uid()
    or (organization_id is not null and public.is_org_member(organization_id))
  ) with check (user_id = auth.uid());
create policy "workflows own or org rows" on public.workflows
  for all to authenticated using (
    user_id = auth.uid()
    or (organization_id is not null and public.is_org_member(organization_id))
  ) with check (user_id = auth.uid());
create policy "workflow logs own rows" on public.workflow_logs
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
