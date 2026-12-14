-- NuriOpps database schema.
-- Run once in: Supabase Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Safe to re-run (uses IF NOT EXISTS / OR REPLACE).

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id                   uuid primary key references auth.users (id) on delete cascade,
  full_name            text,
  location             text default 'Harare, Zimbabwe',
  headline             text,
  skills               text[] not null default '{}',
  tech_stack           text[] not null default '{}',
  interests            text[] not null default '{}',
  past_projects        text,
  telegram_enabled     boolean not null default false,
  telegram_chat_id     text,
  email_digest_enabled boolean not null default false,
  digest_email         text,
  last_scan_at         timestamptz,
  seeded               boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- ----------------------------------------------------------- opportunities
create table if not exists public.opportunities (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  title                text not null,
  category             text not null check (category in ('Hackathon', 'Certification', 'Research')),
  organizer            text,
  location_mode        text not null check (location_mode in ('Zimbabwe', 'Africa', 'Remote')),
  deadline             timestamptz,
  requirements         text[] not null default '{}',
  checked_requirements integer[] not null default '{}',
  prize_or_value       text,
  fit_score            integer not null default 0 check (fit_score between 0 and 100),
  fit_reasoning        text,
  tailored_pitch       text,
  apply_url            text not null,
  url_hash             text not null,
  status               text not null default 'discovered'
                         check (status in ('discovered', 'shortlisted', 'drafting', 'submitted', 'won')),
  saved                boolean not null default false,
  source               text not null default 'manual',
  reminder_sent_at     timestamptz,
  discovered_at        timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  -- the scanner upserts on this pair to de-duplicate
  constraint opportunities_user_url_unique unique (user_id, url_hash)
);

create index if not exists opportunities_user_deadline_idx
  on public.opportunities (user_id, deadline);

-- if you already created the table before reminders existed:
alter table public.opportunities add column if not exists reminder_sent_at timestamptz;

-- --------------------------------------------------------------- scan_logs
create table if not exists public.scan_logs (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  trigger              text not null check (trigger in ('cron', 'manual')),
  status               text not null default 'running' check (status in ('running', 'success', 'error')),
  results_found        integer not null default 0,
  opportunities_added  integer not null default 0,
  message              text,
  started_at           timestamptz not null default now(),
  finished_at          timestamptz
);

create index if not exists scan_logs_user_started_idx
  on public.scan_logs (user_id, started_at desc);

-- ------------------------------------------------- row level security (RLS)
alter table public.profiles      enable row level security;
alter table public.opportunities enable row level security;
alter table public.scan_logs     enable row level security;

drop policy if exists "profiles: own row"      on public.profiles;
drop policy if exists "opportunities: own rows" on public.opportunities;
drop policy if exists "scan_logs: own rows"     on public.scan_logs;

create policy "profiles: own row" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

create policy "opportunities: own rows" on public.opportunities
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "scan_logs: own rows" on public.scan_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ------------------------------- auto-create a profile when someone signs up
-- Without this the dashboard has no profile row and bounces you to /auth/login.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill: accounts created before this schema existed.
insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;

-- =========================================================== v2 upgrades
-- Weekly briefing, score breakdown, source health, shareable card.
-- Idempotent: safe on both fresh installs and existing databases.

-- "Why this score" component breakdown (JSON, produced by the AI scorer)
alter table public.opportunities add column if not exists fit_breakdown jsonb;

-- Per-search-query yield for each scan (source health panel)
alter table public.scan_logs add column if not exists query_stats jsonb;

-- Public shareable builder card at /u/<slug>. Off by default.
alter table public.profiles add column if not exists card_enabled boolean not null default false;
alter table public.profiles add column if not exists card_slug text;
alter table public.profiles add column if not exists card_looking_for text;
alter table public.profiles add column if not exists linkedin_url text;
create unique index if not exists profiles_card_slug_key
  on public.profiles (card_slug) where card_slug is not null;

-- ======================================================== v3: scan memory
-- Remembers pages the AI already rejected (irrelevant or expired), so each scan
-- spends its page budget on NEW pages instead of re-reading the same junk.
create table if not exists public.scan_seen (
  user_id   uuid not null references auth.users (id) on delete cascade,
  url_hash  text not null,
  verdict   text not null check (verdict in ('irrelevant', 'expired')),
  seen_at   timestamptz not null default now(),
  primary key (user_id, url_hash)
);

alter table public.scan_seen enable row level security;
drop policy if exists "scan_seen: own rows" on public.scan_seen;
create policy "scan_seen: own rows" on public.scan_seen
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================ v4: CV assistant
-- A condensed text summary of your CV (never the PDF itself), so the Apply Copilot
-- and fit scoring can use real details from your experience.
alter table public.profiles add column if not exists cv_summary text;
alter table public.profiles add column if not exists cv_updated_at timestamptz;

-- =============================================================== v5: prep room
-- One workspace per opportunity: plan, judging criteria, team, submission links.
alter table public.opportunities add column if not exists prep jsonb;
