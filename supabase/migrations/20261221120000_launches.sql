-- Launch app: sites, pages and content going live, one-off or on a weekly/monthly routine.
-- Run after the init migration: SQL Editor → New query → paste → Run. Safe to run again.

create table if not exists public.launches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  kind text not null default 'page' check (kind in ('site', 'page', 'content')),
  url text,
  go_live date,                                 -- planned go-live date (empty = draft)
  repeat text not null default 'once' check (repeat in ('once', 'weekly', 'monthly')),
  live boolean not null default false,
  live_on date,                                 -- the day it actually went live
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists launches_org_idx on public.launches (org_id);

-- Same rule as every other table: only members of the organisation can see or change its launches.
alter table public.launches enable row level security;
drop policy if exists "launches: members all" on public.launches;
create policy "launches: members all" on public.launches for all
  using (public.is_member(org_id)) with check (public.is_member(org_id));
