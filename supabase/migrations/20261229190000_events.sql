-- Calendar: events shown on the Dashboard's Schedule panel.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  start_on date not null,
  end_on date not null,                -- the last day, the same as start_on for one day
  start_time time,                     -- empty = all day
  end_time time,
  repeat text not null default 'once' check (repeat in ('once', 'weekly', 'fortnightly', 'monthly', 'yearly')),
  repeat_until date,                   -- empty = carries on
  skips jsonb not null default '[]',   -- start dates taken out of a repeating event
  color text,                          -- empty = the organisation's colour
  notes text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_on >= start_on)
);
create index if not exists events_org_idx on public.events (org_id);

-- You can only see and change events in organisations you're a member of.
alter table public.events enable row level security;
drop policy if exists "events: members all" on public.events;
create policy "events: members all" on public.events for all to authenticated
  using (public.is_member(org_id)) with check (public.is_member(org_id));
grant select, insert, update, delete on public.events to authenticated;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
