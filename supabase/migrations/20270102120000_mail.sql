-- Your Microsoft 365 mailbox in Comms (see docs/mail.md and api/mail.js). No emails are saved here: they're read from Microsoft as you look.
-- Run in the ENDOMETER project: SQL Editor → New query → paste → Run. Safe to run again.

do $$ begin
  if to_regclass('public.organisations') is null then raise exception 'This looks like the wrong project. Run it in the ENDOMETER project.'; end if;
end $$;

-- The mailbox you've connected. `tokens` is what lets Endometer into it, locked with a key that only the server has.
create table if not exists public.mail_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  address text not null check (length(address) <= 254),
  name text check (length(name) <= 200),
  tokens text not null check (length(tokens) <= 20000),
  created_at timestamptz not null default now()
);

-- Conversations you've stopped waiting on. One comes back if you write in it again.
create table if not exists public.mail_quiet (
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  thread text not null check (length(thread) between 1 and 500),
  at timestamptz not null default now(),
  primary key (user_id, thread)
);

alter table public.mail_accounts enable row level security;
alter table public.mail_quiet enable row level security;
drop policy if exists "own mailbox" on public.mail_accounts;
create policy "own mailbox" on public.mail_accounts for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "own quiet mail" on public.mail_quiet;
create policy "own quiet mail" on public.mail_quiet for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.mail_accounts, public.mail_quiet from anon, authenticated;
grant select, insert, update, delete on public.mail_accounts, public.mail_quiet to authenticated;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
