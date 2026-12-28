-- Status: gives each component a backlog, before Now, Next and Later.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

alter table public.component_tasks drop constraint if exists component_tasks_lane_check;
alter table public.component_tasks add constraint component_tasks_lane_check
  check (lane in ('backlog', 'now', 'next', 'later'));
