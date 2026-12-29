-- Schedule: your daily routine, and what's been ticked off each day.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

-- Things you do that aren't in the calendar, like brushing teeth or putting a wash on.
create table if not exists public.routine (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  at_time time,                                          -- empty = any time
  days jsonb not null default '[1, 2, 3, 4, 5, 6, 7]',   -- Monday = 1
  start_on date not null default current_date,
  ended_on date,                                         -- the first day it no longer shows. One day after start_on for a one-off
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists routine_org_idx on public.routine (org_id);

-- One row for each thing ticked off on a day: a routine item, or an event in the calendar.
create table if not exists public.schedule_ticks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  day date not null,
  routine_id uuid references public.routine (id) on delete cascade,
  event_id uuid references public.events (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (num_nonnulls(routine_id, event_id) = 1),
  unique (day, routine_id),
  unique (day, event_id)
);

-- You can only see and change these in organisations you're a member of.
do $$
declare t text;
begin
  foreach t in array array['routine', 'schedule_ticks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%1$s: members all" on public.%1$I', t);
    execute format('create policy "%1$s: members all" on public.%1$I for all to authenticated using (public.is_member(org_id)) with check (public.is_member(org_id))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
