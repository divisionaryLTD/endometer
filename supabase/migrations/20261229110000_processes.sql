-- Processes: an item with the type "process" is a blueprint made of steps. Running it makes a numbered run, and the run's steps
-- land in the inbox or a queue one at a time: finishing one brings in the next.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

alter table public.inbox drop constraint if exists inbox_run_fk;
-- The project tasks SQL adds this too, so either can be run again on its own.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'items_id_org_key' and conrelid = 'public.items'::regclass) then
    alter table public.items add constraint items_id_org_key unique (id, org_id);
  end if;
end $$;

-- The blueprint's steps, and where each one lands (queue_id and bucket work as they do on the inbox).
create table if not exists public.process_steps (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  process_id uuid not null,
  title text not null check (length(trim(title)) > 0),
  queue_id uuid references public.queues (id) on delete set null,
  bucket text not null default 'attention' check (bucket in ('attention', 'waiting', 'money')),
  position double precision not null default extract(epoch from clock_timestamp()),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint process_steps_process_fk foreign key (process_id, org_id) references public.items (id, org_id) on delete cascade on update cascade
);
create index if not exists process_steps_process_idx on public.process_steps (process_id);

-- Each time a process is run. It keeps its own copy of the steps, so changing the blueprint never changes a run already going.
create table if not exists public.process_runs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  process_id uuid not null,
  number int not null,                 -- 1, 2, 3… for each process
  steps jsonb not null,                -- [{ title, queue_id, bucket }]
  step int not null default 1,         -- the step it has reached
  status text not null default 'running' check (status in ('running', 'done', 'stopped')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id),
  unique (process_id, number),
  constraint process_runs_process_fk foreign key (process_id, org_id) references public.items (id, org_id) on delete cascade on update cascade
);

-- Which run an inbox row is a step of, and which step. Deleting a process leaves what's already in your queues as ordinary tasks.
alter table public.inbox add column if not exists run_id uuid;
alter table public.inbox add column if not exists step_no int;
alter table public.inbox add constraint inbox_run_fk foreign key (run_id, org_id)
  references public.process_runs (id, org_id) on delete set null (run_id) on update cascade;
create unique index if not exists inbox_run_step_idx on public.inbox (run_id, step_no) where run_id is not null;

-- You can only see and change these in organisations you're a member of.
do $$
declare t text;
begin
  foreach t in array array['process_steps', 'process_runs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%1$s: members all" on public.%1$I', t);
    execute format('create policy "%1$s: members all" on public.%1$I for all to authenticated using (public.is_member(org_id)) with check (public.is_member(org_id))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- These all run as the person using them, so the rules above still apply.
-- Puts step n of a run in its queue. If that queue has been deleted since, it goes to the inbox.
create or replace function public.land_step(run uuid, n int) returns void language plpgsql set search_path = '' as $$
declare r public.process_runs; s jsonb;
begin
  update public.process_runs x set step = n, updated_at = now() where x.id = run returning * into r;
  s := r.steps -> (n - 1);
  if s is null then return; end if;
  insert into public.inbox (org_id, title, bucket, queue_id, run_id, step_no)
  values (r.org_id, s ->> 'title', coalesce(s ->> 'bucket', 'attention'),
    (select q.id from public.queues q where q.id = (s ->> 'queue_id')::uuid), r.id, n)
  on conflict (run_id, step_no) where run_id is not null do nothing;
end $$;

create or replace function public.start_process(process uuid) returns public.process_runs language plpgsql set search_path = '' as $$
declare p public.items; r public.process_runs; list jsonb;
begin
  select * into p from public.items i where i.id = process and i.type = 'process' for update; -- one at a time, so numbers never clash
  if p.id is null then raise exception 'That process no longer exists.'; end if;
  select jsonb_agg(jsonb_build_object('title', x.title, 'queue_id', x.queue_id, 'bucket', x.bucket) order by x.position, x.created_at)
    into list from public.process_steps x where x.process_id = p.id;
  if list is null then raise exception 'Add a step to the process first.'; end if;
  insert into public.process_runs (org_id, process_id, number, steps)
  values (p.org_id, p.id, coalesce((select max(x.number) from public.process_runs x where x.process_id = p.id), 0) + 1, list) returning * into r;
  perform public.land_step(r.id, 1);
  return r;
end $$;

-- Stopping takes the waiting step out of its queue. Resuming puts it back.
create or replace function public.stop_run(run uuid) returns void language plpgsql set search_path = '' as $$
begin
  update public.process_runs r set status = 'stopped', updated_at = now() where r.id = run and r.status = 'running';
  if found then delete from public.inbox i where i.run_id = run and not i.done; end if;
end $$;

create or replace function public.resume_run(run uuid) returns void language plpgsql set search_path = '' as $$
declare r public.process_runs;
begin
  select * into r from public.process_runs x where x.id = run and x.status <> 'done' for update;
  if r.id is null then return; end if;
  update public.process_runs x set status = 'running' where x.id = run;
  if not exists (select 1 from public.inbox i where i.run_id = run and not i.done) then perform public.land_step(run, r.step); end if;
end $$;

-- Finishing a step brings in the next, or ends the run after the last. Putting a finished step back undoes that.
-- It's done here, not in the app, so it also works when a step is ticked somewhere else, like the Chrome extension.
create or replace function public.step_ticked() returns trigger language plpgsql set search_path = '' as $$
declare r public.process_runs; total int;
begin
  select * into r from public.process_runs x where x.id = new.run_id for update;
  if r.id is null or r.status = 'stopped' then return null; end if;
  total := jsonb_array_length(r.steps);
  if new.done and new.step_no = r.step then
    if r.step < total then perform public.land_step(r.id, r.step + 1);
    else update public.process_runs x set status = 'done', updated_at = now() where x.id = r.id; end if;
  elsif not new.done and new.step_no = r.step and r.status = 'done' then
    update public.process_runs x set status = 'running', updated_at = now() where x.id = r.id;
  elsif not new.done and new.step_no = r.step - 1 and r.status = 'running' then
    delete from public.inbox i where i.run_id = r.id and i.step_no = r.step and not i.done;
    update public.process_runs x set step = new.step_no, updated_at = now() where x.id = r.id;
  end if;
  return null;
end $$;
drop trigger if exists inbox_step_ticked on public.inbox;
create trigger inbox_step_ticked after update of done on public.inbox for each row
  when (new.run_id is not null and new.done is distinct from old.done) execute function public.step_ticked();

grant execute on function public.land_step(uuid, int), public.start_process(uuid), public.stop_run(uuid), public.resume_run(uuid) to authenticated;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
