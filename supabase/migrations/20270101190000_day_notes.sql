-- Today notes: short notes kept by day, in the Today tab behind the logo.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

create table if not exists public.day_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  day date not null,
  body text not null check (length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists day_notes_mine on public.day_notes (user_id, created_at desc);

-- Your notes are yours: nobody else in an organisation can see or change them.
alter table public.day_notes enable row level security;
drop policy if exists "own day notes" on public.day_notes;
create policy "own day notes" on public.day_notes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.day_notes from anon, authenticated;
grant select, insert, delete on public.day_notes to authenticated;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
