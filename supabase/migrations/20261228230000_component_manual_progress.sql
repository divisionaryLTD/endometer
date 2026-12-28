-- Status: progress is worked out from a component's cards, unless manual_progress says it's given by hand.
-- Also allows the Warning and Issue statuses, in case the two migrations before this were missed.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

do $$
begin
  if not exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'components' and column_name = 'manual_progress') then
    alter table public.components add column manual_progress boolean not null default false;
    -- Keep a % you've already set where there are no cards to work it out from.
    update public.components c set manual_progress = true
      where c.progress > 0 and not exists (select 1 from public.component_tasks t where t.component_id = c.id);
  end if;
end $$;

alter table public.components drop constraint if exists components_status_check;
alter table public.components add constraint components_status_check
  check (status in ('planned', 'active', 'progress', 'warning', 'issue', 'hold', 'done'));

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
