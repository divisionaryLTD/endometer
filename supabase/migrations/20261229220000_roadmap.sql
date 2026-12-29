-- Roadmap: goals and milestones, and start and finish dates for projects so they can show there too.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

create table if not exists public.roadmap (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  start_on date,                                             -- no dates at all = not planned in yet
  end_on date,                                               -- empty = a milestone, on start_on
  lane text check (lane in ('now', 'next', 'later')),        -- empty = worked out from its dates
  done boolean not null default false,
  color text,                                                -- empty = the organisation's colour
  notes text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint roadmap_dates check (end_on >= start_on)
);
create index if not exists roadmap_org_idx on public.roadmap (org_id);

-- You can only see and change these in organisations you're a member of.
alter table public.roadmap enable row level security;
drop policy if exists "roadmap: members all" on public.roadmap;
create policy "roadmap: members all" on public.roadmap for all to authenticated
  using (public.is_member(org_id)) with check (public.is_member(org_id));
grant select, insert, update, delete on public.roadmap to authenticated;

-- When a project starts and finishes.
alter table public.items add column if not exists start_on date;
alter table public.items add column if not exists end_on date;
alter table public.items drop constraint if exists items_dates;
alter table public.items add constraint items_dates check (end_on >= start_on);

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
