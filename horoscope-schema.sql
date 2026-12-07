-- =====================================================================
-- TheHopeTarot — horoscope content store (Supabase / Postgres).
-- Run once in the target project's SQL editor (or via migration), after
-- supabase-schema.sql. Holds generated / reviewed horoscope articles for
-- every sign and period (daily, weekly, monthly, half-yearly).
--
-- RLS is ON with no public policy: only the backend service role (which
-- bypasses RLS) reads/writes. The storefront never touches this table; it
-- reads published content through the /api/horoscope function.
-- =====================================================================
create extension if not exists "pgcrypto";

-- content lifecycle
do $$ begin
  create type horoscope_status as enum ('draft', 'scheduled', 'published', 'failed', 'archived');
exception when duplicate_object then null; end $$;

create table if not exists public.horoscope_content (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  -- identity (the unique key of a horoscope)
  sign           text not null,             -- aries … pisces
  period         text not null,             -- daily | weekly | monthly | half-yearly
  period_start   date not null,             -- first day the reading is active (Asia/Kolkata)
  period_end     date not null,             -- last day the reading is active

  -- article body
  title          text,
  intro          text,
  overview       text,
  sections       jsonb not null default '{}'::jsonb,  -- { career, business, money, love, marriage, health, education, travel, opportunities, focus, avoid }
  lucky          jsonb not null default '{}'::jsonb,  -- { color, number, day, time, direction, best_match }
  remedies       text,
  closing        text,

  -- seo
  seo_title      text,
  seo_description text,
  canonical_url  text,

  -- provenance + lifecycle
  status         horoscope_status not null default 'draft',
  provider       text,                      -- e.g. "llm:anthropic:claude-sonnet-5" or "sigastra"
  model          text,
  version        integer not null default 1,
  generation     jsonb not null default '{}'::jsonb,  -- prompt hash, tokens, cost, latency, warnings
  published_at   timestamptz,

  -- one row per sign+period+start; regeneration upserts in place
  constraint horoscope_content_uq unique (sign, period, period_start)
);

create index if not exists horoscope_content_lookup_idx
  on public.horoscope_content (period, sign, status, period_start desc);
create index if not exists horoscope_content_active_idx
  on public.horoscope_content (period, sign, period_end desc)
  where status = 'published';

-- keep updated_at fresh
create or replace function public.touch_horoscope_updated_at() returns trigger as $$
begin new.updated_at = now(); return new; end; $$ language plpgsql set search_path = '';

drop trigger if exists horoscope_content_touch on public.horoscope_content;
create trigger horoscope_content_touch before update on public.horoscope_content
  for each row execute function public.touch_horoscope_updated_at();

alter table public.horoscope_content enable row level security;
-- (no policies: service role only)
