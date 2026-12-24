-- Tracking and Performance: things you log or aim for, and what was logged each day. Shown on the Dashboard.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

create table if not exists public.trackers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  -- check = yes or no each day, count = a number you log. The rest count themselves from Endometer.
  kind text not null default 'check' check (kind in ('check', 'count', 'inbox', 'items', 'launches', 'money_in')),
  unit text,                                                 -- e.g. calls, minutes
  target numeric(12, 2) not null default 1 check (target > 0),
  period text not null default 'day' check (period in ('day', 'week', 'month')),
  days smallint[] not null default '{1,2,3,4,5,6,7}',        -- daily targets only: which days it's due, Monday = 1
  history jsonb not null default '[]',                       -- earlier targets, as [{"before": "2027-01-05", "target": 3}]
  start_on date not null default current_date,
  ended_on date,                                             -- set when you stop tracking it; past days are kept
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id)
);
create index if not exists trackers_org_idx on public.trackers (org_id);

create table if not exists public.tracker_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  tracker_id uuid not null,
  day date not null,                                         -- the day it counts towards
  amount numeric(12, 2) not null default 1 check (amount > 0),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A log always belongs to the same organisation as its tracker, and goes if the tracker is deleted.
  foreign key (tracker_id, org_id) references public.trackers (id, org_id) on delete cascade on update cascade
);
create index if not exists tracker_logs_org_idx on public.tracker_logs (org_id, created_at desc);
create index if not exists tracker_logs_tracker_idx on public.tracker_logs (tracker_id, day);

-- Same rule as every other table: only members of the organisation can see or change them.
alter table public.trackers enable row level security;
alter table public.tracker_logs enable row level security;
drop policy if exists "trackers: members all" on public.trackers;
create policy "trackers: members all" on public.trackers for all to authenticated
  using (public.is_member(org_id)) with check (public.is_member(org_id));
drop policy if exists "tracker_logs: members all" on public.tracker_logs;
create policy "tracker_logs: members all" on public.tracker_logs for all to authenticated
  using (public.is_member(org_id)) with check (public.is_member(org_id));
grant select, insert, update, delete on public.trackers, public.tracker_logs to authenticated;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
