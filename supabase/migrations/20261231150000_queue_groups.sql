-- Queue groups: keep related queues together, such as everything for getting 10x bigger.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

create table if not exists public.queue_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  org_id uuid not null references public.organisations (id) on delete cascade,   -- a group always belongs to one organisation
  name text not null check (length(trim(name)) between 1 and 60),
  position double precision not null default extract(epoch from clock_timestamp()),
  created_at timestamptz not null default now()
);
create index if not exists queue_groups_user_idx on public.queue_groups (user_id);
create index if not exists queue_groups_org_idx on public.queue_groups (org_id);

-- Which group a queue is in (empty = none). Deleting a group keeps its queues.
alter table public.queues add column if not exists group_id uuid references public.queue_groups (id) on delete set null;
create index if not exists queues_group_idx on public.queues (group_id);

-- Like queues, each person sees and changes only their own.
alter table public.queue_groups enable row level security;
drop policy if exists "own queue groups" on public.queue_groups;
create policy "own queue groups" on public.queue_groups for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.is_member(org_id));
-- A group's organisation is set when it's created, so only its name and place can change.
revoke all on public.queue_groups from anon, authenticated;
grant select, insert, delete on public.queue_groups to authenticated;
grant update (name, position) on public.queue_groups to authenticated;

-- A group only holds its own organisation's queues. One that doesn't fit, or moves to another organisation, is left ungrouped.
create or replace function public.queue_group_fits() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.group_id is not null and not exists (
    select 1 from public.queue_groups g where g.id = new.group_id and g.org_id = new.org_id and g.user_id = new.user_id
  ) then new.group_id := null; end if;
  return new;
end $$;
drop trigger if exists queue_group_fits on public.queues;
create trigger queue_group_fits before insert or update on public.queues
  for each row execute function public.queue_group_fits();

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
