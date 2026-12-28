-- Status: lets a component be marked Issue.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

alter table public.components drop constraint if exists components_status_check;
alter table public.components add constraint components_status_check
  check (status in ('planned', 'active', 'progress', 'issue', 'hold', 'done'));
