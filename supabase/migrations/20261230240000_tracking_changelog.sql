-- Lets a target in Tracking count the changelog entries added to Endometer.
-- Run in the ENDOMETER project, after the tracking SQL: SQL Editor → New query → paste → Run. Safe to run again.

alter table public.trackers drop constraint if exists trackers_kind_check;
alter table public.trackers add constraint trackers_kind_check check (kind in ('check', 'count', 'inbox', 'items', 'launches', 'money_in', 'changelog'));
