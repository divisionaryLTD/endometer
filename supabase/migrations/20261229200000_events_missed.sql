-- Calendar: mark an event as didn't happen.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

alter table public.events add column if not exists missed jsonb not null default '[]'; -- start dates that didn't happen

-- Let the app see the change straight away.
notify pgrst, 'reload schema';
