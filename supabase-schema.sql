-- =====================================================================
-- TheHopeTarot — Supabase schema for calculator + report/consultation data.
-- Run this once in the target project's SQL editor (or via migration).
-- Birth/contact fields are stored as TEXT so a malformed value never blocks
-- an insert; the full raw payload is kept in the `inputs` jsonb column.
-- RLS is enabled with NO public policies: only the backend (service role,
-- which bypasses RLS) can read/write. The browser never touches these tables.
-- =====================================================================
create extension if not exists "pgcrypto";

-- Every calculator run / lead (numerology + Vedic), with the computed result.
create table if not exists public.calc_submissions (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  tool         text not null,
  name         text,
  phone        text,
  email        text,
  dob          text,
  tob          text,
  place        text,
  gender       text,
  vehicle      text,
  year         text,
  partner_name text,
  partner_dob  text,
  partner_tob  text,
  partner_place text,
  inputs       jsonb,
  result       jsonb,
  source       text default 'calculator',
  user_agent   text
);
create index if not exists calc_submissions_tool_idx    on public.calc_submissions (tool);
create index if not exists calc_submissions_created_idx  on public.calc_submissions (created_at desc);

-- Report / consultation enquiries (lead capture, no computed result).
create table if not exists public.report_leads (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  report_slug  text,
  name         text,
  phone        text,
  email        text,
  dob          text,
  tob          text,
  place        text,
  gender       text,
  message      text,
  inputs       jsonb,
  source       text default 'report',
  user_agent   text
);
create index if not exists report_leads_slug_idx    on public.report_leads (report_slug);
create index if not exists report_leads_created_idx on public.report_leads (created_at desc);

alter table public.calc_submissions enable row level security;
alter table public.report_leads     enable row level security;
-- No policies on purpose: anon/public keys get zero access; the service-role
-- backend bypasses RLS. Do NOT add a public insert policy.

-- Report purchases (made-to-order): birth-data intake + fulfillment lifecycle.
create table if not exists public.report_orders (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  report_type   text not null,            -- e.g. 'soul-purpose'
  report_title  text,
  variant_id    text,                     -- Shopify variant numeric id
  tier          text,                     -- 'standard' | 'premium' (if used)
  buy_mode      text default 'self',      -- 'self' | 'gift'
  -- subject / birth data (all text so a malformed value never blocks insert)
  name          text,
  display_name  text,
  email         text,
  phone         text,
  dob           text,
  tob           text,
  birth_time_confidence text,             -- documented | remembered | approximate | unknown
  place         text,
  latitude      text,
  longitude     text,
  timezone      text,
  language      text,
  focus_questions text,
  current_residence text,
  gender        text,
  consent       boolean default false,
  extra         jsonb,                    -- report-specific fields (partner, name spellings, baby prefs…)
  inputs        jsonb,                    -- full raw payload
  -- fulfillment lifecycle
  status        text default 'intake',    -- intake | paid | generating | in_review | delivered | regenerate | cancelled
  shopify_order_id text,
  shopify_line_item_id text,
  report_version text,
  delivered_at  timestamptz,
  user_agent    text
);
-- Idempotency: a per-attempt token from the form. Repeated submits with the same
-- token return the first order instead of inserting a duplicate. Nullable, so
-- legacy/tokenless submits still insert (Postgres treats nulls as distinct).
alter table public.report_orders add column if not exists client_token text;
create unique index if not exists report_orders_client_token_key on public.report_orders (client_token);
create index if not exists report_orders_type_idx    on public.report_orders (report_type);
create index if not exists report_orders_status_idx  on public.report_orders (status);
create index if not exists report_orders_created_idx on public.report_orders (created_at desc);

alter table public.report_orders enable row level security;
-- No public policies: only the service-role backend reads/writes.
