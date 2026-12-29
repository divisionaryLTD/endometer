-- Projects hold tasks: anything in the inbox or a queue can be linked to one project (an item with the type "project"), or none.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.
-- Nothing you already have changes: every existing task starts with no project.

alter table public.inbox add column if not exists project_id uuid; -- empty = no project

-- A task and its project always belong to the same organisation.
-- Deleting a project keeps its tasks where they are and only clears the link.
alter table public.inbox drop constraint if exists inbox_project_fk;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'items_id_org_key' and conrelid = 'public.items'::regclass) then
    alter table public.items add constraint items_id_org_key unique (id, org_id);
  end if;
end $$;
alter table public.inbox add constraint inbox_project_fk foreign key (project_id, org_id)
  references public.items (id, org_id) on delete set null (project_id) on update cascade;
create index if not exists inbox_project_idx on public.inbox (project_id);

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
