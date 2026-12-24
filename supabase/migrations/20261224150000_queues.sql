-- Queues: your own ordered lists beside the Dashboard inbox.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

create table if not exists public.queues (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  name text not null check (length(trim(name)) between 1 and 60),
  org_id uuid references public.organisations (id) on delete set null,   -- empty = shown for every organisation
  bucket text check (bucket in ('waiting', 'money')),                    -- set on the two built-in queues only
  hidden boolean not null default false,
  position double precision not null default extract(epoch from clock_timestamp()),
  created_at timestamptz not null default now(),
  unique (user_id, bucket)
);

-- Which queue something is in (empty = the inbox, or Waiting/Money by its bucket), and its place there.
-- Deleting a queue sends what's in it back to the inbox.
alter table public.inbox add column if not exists queue_id uuid references public.queues (id) on delete set null;
alter table public.inbox add column if not exists position double precision;
update public.inbox set position = extract(epoch from created_at) where position is null;
alter table public.inbox alter column position set default extract(epoch from clock_timestamp());
create index if not exists inbox_queue_idx on public.inbox (queue_id);

-- Each person sees and changes only their own queues.
alter table public.queues enable row level security;
drop policy if exists "own queues" on public.queues;
create policy "own queues" on public.queues for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and (org_id is null or public.is_member(org_id)));
grant select, insert, update, delete on public.queues to authenticated;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
