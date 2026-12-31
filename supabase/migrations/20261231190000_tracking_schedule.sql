-- Lets a target in Tracking count itself from the Schedule: hit when 75% or more of the day is ticked off.
-- Run in the ENDOMETER project, after the inbox zero and routine SQL: SQL Editor → New query → paste → Run. Safe to run again.

alter table public.trackers drop constraint if exists trackers_kind_check;
alter table public.trackers add constraint trackers_kind_check check (kind in ('check', 'count', 'inbox', 'inbox_zero', 'items', 'launches', 'money_in', 'changelog', 'schedule'));

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
