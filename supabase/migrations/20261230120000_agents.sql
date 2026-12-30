-- Agents: assistants that work in modes, on their own, on a schedule or as steps of a process (see docs/agents.md and api/agent.js).
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.
-- It replaces land_step() and start_process() from the processes SQL, so if you ever run that one again, run this one after it.

create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,   -- it only sees this organisation
  title text not null check (length(trim(title)) between 1 and 60),
  about text,
  paused boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A mode is how an agent is working: its instructions, what it can use, how far it can go alone, and its limits.
create table if not exists public.agent_modes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  agent_id uuid not null references public.agents (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 40),
  instructions text check (length(instructions) <= 5000),
  level text not null default 'read' check (level in ('read', 'suggest', 'approve', 'alone')),
  tools jsonb not null default '{}',             -- { money: 'read', budgets: 'read' or 'change', inbox: 'read' or 'change', projects: 'read', status: 'read', email: 'draft' }
  max_steps int not null default 15 check (max_steps between 1 and 40),
  max_pence int not null default 25 check (max_pence between 1 and 500),
  next_id uuid references public.agent_modes (id) on delete set null,   -- the mode it may ask to change to
  position double precision not null default extract(epoch from clock_timestamp()),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists agent_modes_agent_idx on public.agent_modes (agent_id);

-- Each time an agent works. It keeps its own copy of the mode, so changing a mode never changes a run already going.
create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  agent_id uuid references public.agents (id) on delete set null,
  mode_id uuid references public.agent_modes (id) on delete set null,
  agent_name text not null,
  mode jsonb not null,
  started_by text not null default 'you' check (started_by in ('you', 'process', 'automation', 'again')),
  inbox_id uuid references public.inbox (id) on delete set null,   -- the step it's doing, or the row where it needs you
  status text not null default 'queued' check (status in ('queued', 'running', 'waiting', 'done', 'limit', 'failed', 'closed')),
  note text,                                     -- what you asked it to do differently
  earlier jsonb,                                 -- what the run before it did, when it's asked again
  summary text,
  log jsonb not null default '[]',               -- [{ title, note }], in the order it happened
  actions jsonb not null default '[]',           -- [{ kind, label, detail, data, state }]
  wants_id uuid references public.agent_modes (id) on delete set null,   -- the mode it's asking to change to
  steps int not null default 0,
  pence numeric(8, 2) not null default 0,        -- about, worked out from Claude's dollar prices
  started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists agent_runs_org_idx on public.agent_runs (org_id, created_at desc);
create index if not exists agent_runs_inbox_idx on public.agent_runs (inbox_id);

-- When something happens, run an agent in a mode, or start a process.
create table if not exists public.agent_automations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  kind text not null check (kind in ('transaction', 'inbox', 'daily', 'weekly', 'monthly')),
  at_time time not null default '08:00',
  day int not null default 1 check (day between 1 and 31),   -- weekly: Monday = 1. monthly: the date, or the last day if it's shorter
  mode_id uuid references public.agent_modes (id) on delete cascade,
  process_id uuid references public.items (id) on delete cascade,
  enabled boolean not null default true,
  checked_at timestamptz not null default now(),   -- anything up to here has been dealt with
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(mode_id, process_id) = 1)
);

alter table public.process_steps add column if not exists mode_id uuid references public.agent_modes (id) on delete set null; -- empty = you do it
alter table public.inbox add column if not exists by_agent boolean not null default false; -- so one agent's work never sets off another

-- You can only see and change these in organisations you're a member of.
do $$
declare t text;
begin
  foreach t in array array['agents', 'agent_modes', 'agent_runs', 'agent_automations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%1$s: members all" on public.%1$I', t);
    execute format('create policy "%1$s: members all" on public.%1$I for all to authenticated using (public.is_member(org_id)) with check (public.is_member(org_id))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- The functions below run as the signed-in person, so the rules above apply inside them too.

-- Puts a run in line. The app sends it to api/agent.js. Nothing happens if the agent is paused or the mode has gone.
create or replace function public.queue_agent(p_mode uuid, p_by text, p_inbox uuid default null, p_note text default null, p_earlier jsonb default null)
returns public.agent_runs language plpgsql set search_path = '' as $$
declare m public.agent_modes; a public.agents; r public.agent_runs;
begin
  select * into m from public.agent_modes x where x.id = p_mode;
  select * into a from public.agents x where x.id = m.agent_id and not x.paused;
  if a.id is null then return null; end if;
  insert into public.agent_runs (org_id, agent_id, mode_id, agent_name, mode, started_by, inbox_id, note, earlier)
  values (a.org_id, a.id, m.id, a.title, jsonb_build_object('title', m.title, 'instructions', m.instructions, 'level', m.level, 'tools', m.tools,
    'max_steps', m.max_steps, 'max_pence', m.max_pence, 'next_id', m.next_id, 'next', (select x.title from public.agent_modes x where x.id = m.next_id)),
    p_by, p_inbox, nullif(trim(p_note), ''), p_earlier) returning * into r;
  return r;
end $$;

create or replace function public.run_agent(p_mode uuid) returns public.agent_runs language plpgsql set search_path = '' as $$
declare r public.agent_runs;
begin
  r := public.queue_agent(p_mode, 'you');
  if r.id is null then raise exception 'That agent is paused. Resume it first.'; end if;
  return r;
end $$;

-- Takes a run that's waiting its turn, so two devices never do the same one. Null if it's already taken.
create or replace function public.take_agent_run(p_run uuid) returns setof public.agent_runs language sql set search_path = '' as $$
  update public.agent_runs r set status = 'running', started_at = now(), updated_at = now() where r.id = p_run and r.status = 'queued' returning *
$$;

-- Makes one change an agent asked for, if its mode allows it. False if what it was about has gone or changed hands.
create or replace function public.do_agent_action(r public.agent_runs, x jsonb) returns boolean language plpgsql set search_path = '' as $$
declare d jsonb := x -> 'data'; q public.queues;
begin
  if r.mode ->> 'level' = 'read' then return false; end if;
  if x ->> 'kind' = 'budget' and r.mode #>> '{tools,budgets}' = 'change' then
    update public.money m set budget_id = (d ->> 'budget_id')::uuid, updated_at = now()
      where m.id = (d ->> 'id')::uuid and m.org_id = r.org_id and m.kind = 'bill'
        and exists (select 1 from public.money b where b.id = (d ->> 'budget_id')::uuid and b.org_id = r.org_id and b.kind = 'budget');
    return found;
  elsif x ->> 'kind' = 'task' and r.mode #>> '{tools,inbox}' = 'change' then
    insert into public.inbox (org_id, title, note, due, by_agent) values (r.org_id, d ->> 'title', d ->> 'note', d ->> 'due', true);
    return true;
  elsif x ->> 'kind' = 'move' and r.mode #>> '{tools,inbox}' = 'change' then
    select * into q from public.queues y where y.id = (d ->> 'queue_id')::uuid and (y.org_id is null or y.org_id = r.org_id);
    if q.id is null then return false; end if;
    update public.inbox i set queue_id = case when q.bucket is null then q.id end, bucket = coalesce(q.bucket, 'attention'),
      position = extract(epoch from clock_timestamp()), updated_at = now()
      where i.id = (d ->> 'id')::uuid and i.org_id = r.org_id and not i.done and i.run_id is null;
    return found;
  end if;
  return x ->> 'kind' = 'email'; -- a draft: there's nothing to change here
end $$;

-- Saves how a run went. If it needs you it lands in the inbox, or stays as the process step it was doing. If not, that step is finished.
create or replace function public.finish_agent_run(p_run uuid, p_status text, p_summary text, p_log jsonb, p_actions jsonb, p_steps int, p_pence numeric, p_wants uuid default null)
returns public.agent_runs language plpgsql set search_path = '' as $$
declare r public.agent_runs; x jsonb; list jsonb := '[]'; needs boolean; drafts boolean := false; box uuid;
begin
  select * into r from public.agent_runs y where y.id = p_run and y.status = 'running' for update;
  if r.id is null then return null; end if; -- stopped while it was working: change nothing
  if p_status not in ('waiting', 'done', 'limit', 'failed') then raise exception 'Unknown status'; end if;
  if r.mode ->> 'level' = 'read' then p_actions := '[]'; end if;
  if p_status in ('done', 'waiting') and jsonb_array_length(p_actions) > 0 then
    if r.mode ->> 'level' = 'alone' then
      for x in select * from jsonb_array_elements(p_actions) loop
        if x ->> 'kind' = 'email' then drafts := true; list := list || jsonb_build_array(x); -- nothing can send it but you
        else list := list || jsonb_build_array(x || jsonb_build_object('state', case when public.do_agent_action(r, x) then 'done' else 'missed' end)); end if;
      end loop;
      p_actions := list;
      if drafts then p_status := 'waiting'; end if;
    else p_status := 'waiting'; end if;
  end if;
  needs := p_status <> 'done';
  if needs and r.inbox_id is null then
    insert into public.inbox (org_id, title, by_agent) values (r.org_id, r.agent_name || ' needs you', true) returning id into box;
    r.inbox_id := box;
  end if;
  update public.agent_runs y set status = p_status, summary = left(p_summary, 4000), log = p_log, actions = p_actions, steps = p_steps, pence = p_pence,
    wants_id = p_wants, inbox_id = r.inbox_id, updated_at = now() where y.id = r.id returning * into r;
  if not needs and r.inbox_id is not null then update public.inbox i set done = true, updated_at = now() where i.id = r.inbox_id; end if;
  return r;
end $$;

-- Says yes: makes the changes you picked (their places in the list, from 0) and finishes the row in your inbox.
create or replace function public.accept_agent_run(p_run uuid, p_picks int[]) returns public.agent_runs language plpgsql set search_path = '' as $$
declare r public.agent_runs; x jsonb; n int := 0; list jsonb := '[]';
begin
  select * into r from public.agent_runs y where y.id = p_run and y.status in ('waiting', 'limit') for update;
  if r.id is null then raise exception 'That''s already been dealt with.'; end if;
  for x in select * from jsonb_array_elements(r.actions) loop
    if x ->> 'state' in ('done', 'missed') then list := list || jsonb_build_array(x); -- made already, by a mode that can act alone
    else list := list || jsonb_build_array(x || jsonb_build_object('state', case when not (n = any (p_picks)) then 'no' when public.do_agent_action(r, x) then 'done' else 'missed' end)); end if;
    n := n + 1;
  end loop;
  update public.agent_runs y set status = 'done', actions = list, updated_at = now() where y.id = r.id returning * into r;
  update public.inbox i set done = true, updated_at = now() where i.id = r.inbox_id and not i.done;
  return r;
end $$;

-- Says no. A process step stays in its queue for you to do yourself; anything else is finished.
create or replace function public.close_agent_run(p_run uuid) returns void language plpgsql set search_path = '' as $$
declare r public.agent_runs;
begin
  update public.agent_runs y set status = 'closed', updated_at = now() where y.id = p_run and y.status in ('queued', 'running', 'waiting', 'limit', 'failed') returning * into r;
  if r.id is not null then update public.inbox i set done = true, updated_at = now() where i.id = r.inbox_id and i.run_id is null and not i.done; end if;
end $$;

-- Has another go: with a note on what to do differently, or in the mode it asked for. The same inbox row or step carries on.
create or replace function public.again_agent_run(p_run uuid, p_note text default null, p_change boolean default false) returns public.agent_runs language plpgsql set search_path = '' as $$
declare r public.agent_runs; n public.agent_runs;
begin
  select * into r from public.agent_runs y where y.id = p_run and y.status in ('waiting', 'limit', 'failed') for update;
  if r.id is null then raise exception 'That''s already been dealt with.'; end if;
  n := public.queue_agent(case when p_change then r.wants_id else r.mode_id end, 'again', r.inbox_id, p_note,
    jsonb_build_object('mode', r.mode ->> 'title', 'summary', r.summary, 'actions', r.actions));
  if n.id is null then raise exception 'That agent is paused, or the mode has been deleted.'; end if;
  update public.agent_runs y set status = 'closed', updated_at = now() where y.id = r.id;
  return n;
end $$;

-- Ticking off or removing the row a run belongs to ends the run.
create or replace function public.agent_row_gone() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.agent_runs r set status = 'closed', updated_at = now() where r.inbox_id = old.id and r.status in ('queued', 'running', 'waiting', 'limit', 'failed');
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists inbox_agent_ticked on public.inbox;
create trigger inbox_agent_ticked before update of done on public.inbox for each row when (new.done and not old.done) execute function public.agent_row_gone();
drop trigger if exists inbox_agent_deleted on public.inbox;
create trigger inbox_agent_deleted before delete on public.inbox for each row execute function public.agent_row_gone();

-- ================================================================ processes with agent steps
-- As in the processes SQL, but a step can name a mode: its agent starts as soon as the step lands.
create or replace function public.land_step(run uuid, n int) returns void language plpgsql set search_path = '' as $$
declare r public.process_runs; s jsonb; box uuid;
begin
  update public.process_runs x set step = n, updated_at = now() where x.id = run returning * into r;
  s := r.steps -> (n - 1);
  if s is null then return; end if;
  insert into public.inbox (org_id, title, bucket, queue_id, run_id, step_no)
  values (r.org_id, s ->> 'title', coalesce(s ->> 'bucket', 'attention'),
    (select q.id from public.queues q where q.id = (s ->> 'queue_id')::uuid), r.id, n)
  on conflict (run_id, step_no) where run_id is not null do nothing returning id into box;
  if box is not null and s ->> 'mode_id' is not null then perform public.queue_agent((s ->> 'mode_id')::uuid, 'process', box); end if;
end $$;

create or replace function public.start_process(process uuid) returns public.process_runs language plpgsql set search_path = '' as $$
declare p public.items; r public.process_runs; list jsonb;
begin
  select * into p from public.items i where i.id = process and i.type = 'process' for update; -- one at a time, so numbers never clash
  if p.id is null then raise exception 'That process no longer exists.'; end if;
  select jsonb_agg(jsonb_build_object('title', x.title, 'queue_id', x.queue_id, 'bucket', x.bucket, 'mode_id', x.mode_id) order by x.position, x.created_at)
    into list from public.process_steps x where x.process_id = p.id;
  if list is null then raise exception 'Add a step to the process first.'; end if;
  insert into public.process_runs (org_id, process_id, number, steps)
  values (p.org_id, p.id, coalesce((select max(x.number) from public.process_runs x where x.process_id = p.id), 0) + 1, list) returning * into r;
  perform public.land_step(r.id, 1);
  return r;
end $$;

-- ================================================================ automations
-- The last time a schedule came round, in UK time.
create or replace function public.automation_slot(a public.agent_automations) returns timestamptz language plpgsql stable set search_path = '' as $$
declare here timestamp := now() at time zone 'Europe/London'; d date := here::date; slot timestamp;
begin
  for i in 0..62 loop
    if a.kind = 'daily' or (a.kind = 'weekly' and extract(isodow from d) = least(a.day, 7))
      or (a.kind = 'monthly' and extract(day from d) = least(a.day, extract(day from (date_trunc('month', d) + interval '1 month - 1 day')))) then
      slot := d + a.at_time;
      if slot <= here then return slot at time zone 'Europe/London'; end if;
    end if;
    d := d - 1;
  end loop;
  return null;
end $$;

-- Starts whatever is due. The app calls this while it's open. Missed ones run once, however many times they were missed.
create or replace function public.fire_automations() returns int language plpgsql set search_path = '' as $$
declare a public.agent_automations; due boolean; n int := 0; moment timestamptz := now();
begin
  -- A run whose server stopped answering doesn't stay "running" for ever.
  perform public.finish_agent_run(r.id, 'failed', 'It stopped part way through. Try again.', r.log, '[]', r.steps, r.pence)
    from public.agent_runs r where r.status = 'running' and r.started_at < moment - interval '10 minutes';
  -- One nothing has picked up for a day is dropped, so old work never starts by surprise. A process step stays in its queue for you.
  update public.agent_runs r set status = 'closed', updated_at = moment where r.status = 'queued' and r.created_at < moment - interval '1 day';
  for a in select * from public.agent_automations x where x.enabled for update skip locked loop
    if a.kind = 'transaction' then
      due := exists (select 1 from public.bank_transactions t join public.bank_accounts b on b.id = t.account_id where b.org_id = a.org_id and t.created_at > a.checked_at);
    elsif a.kind = 'inbox' then
      due := exists (select 1 from public.inbox i where i.org_id = a.org_id and i.created_at > a.checked_at and not i.by_agent and i.run_id is null and not i.done);
    else due := public.automation_slot(a) > a.checked_at; end if;
    if not coalesce(due, false) then continue; end if;
    begin
      if a.process_id is not null then perform public.start_process(a.process_id); n := n + 1;
      elsif (public.queue_agent(a.mode_id, 'automation')).id is not null then n := n + 1; end if;
    exception when raise_exception then null; -- a process with no steps: leave it, and carry on with the rest
    end;
    update public.agent_automations x set checked_at = moment where x.id = a.id;
  end loop;
  return n;
end $$;

-- An automation starts from when it's switched on, not from what it missed while it was off.
create or replace function public.automation_on() returns trigger language plpgsql set search_path = '' as $$
begin new.checked_at := now(); return new; end $$;
drop trigger if exists agent_automations_on on public.agent_automations;
create trigger agent_automations_on before update on public.agent_automations for each row
  when ((new.enabled and not old.enabled) or new.kind <> old.kind or new.at_time <> old.at_time or new.day <> old.day) execute function public.automation_on();

do $$
declare f text;
begin
  foreach f in array array['queue_agent(uuid, text, uuid, text, jsonb)', 'run_agent(uuid)', 'take_agent_run(uuid)', 'do_agent_action(public.agent_runs, jsonb)',
    'finish_agent_run(uuid, text, text, jsonb, jsonb, int, numeric, uuid)', 'accept_agent_run(uuid, int[])', 'close_agent_run(uuid)',
    'again_agent_run(uuid, text, boolean)', 'automation_slot(public.agent_automations)', 'fire_automations()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
