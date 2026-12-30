-- Agents remember what they've told you, and agents, automations and the bank feed carry on while Endometer is closed.
-- Run in the ENDOMETER project, after the agents SQL: SQL Editor → New query → paste → Run. Safe to run again.
-- It replaces fire_automations() from the agents SQL, so if you ever run that one again, run this one after it.
--
-- How the background part works: once a minute the database starts whatever is due, then calls /api/agent (or /api/bank) with a secret
-- only it knows. The server has no key to the database. Everything it asks for goes through desk() below, which checks the secret and
-- then works as the person whose run it is, so they can reach exactly what they could reach signed in, and nothing else.

do $$ begin
  if to_regclass('public.organisations') is null then raise exception 'This looks like the wrong project. Run it in the ENDOMETER project.'; end if;
  if to_regclass('public.push_config') is null then raise exception 'Run supabase/migrations/20261224200000_notifications.sql first, then this one again.'; end if;
  if to_regclass('public.bank_accounts') is null then raise exception 'Run supabase/migrations/20261229230000_bank_feed.sql first, then this one again.'; end if;
  if to_regclass('public.agent_runs') is null then raise exception 'Run supabase/migrations/20261230120000_agents.sql first, then this one again.'; end if;
end $$;

-- ================================================================ who each one belongs to
alter table public.agent_runs add column if not exists user_id uuid references auth.users (id) on delete set null default auth.uid();
alter table public.agent_automations add column if not exists user_id uuid references auth.users (id) on delete cascade default auth.uid();
alter table public.agent_runs add column if not exists told boolean not null default false;      -- it finished properly, so its summary is something you've been told
alter table public.agent_modes add column if not exists forget_before timestamptz;                 -- it forgets everything up to here
alter table public.bank_accounts add column if not exists asked_at timestamptz;                    -- when the background last tried to update it
alter table public.notify_prefs add column if not exists agents boolean not null default true;

-- Ones made before today go to the organisation's first owner.
do $$
declare t text;
begin
  foreach t in array array['agent_runs', 'agent_automations'] loop
    execute format('update public.%I x set user_id = (select m.user_id from public.org_members m where m.org_id = x.org_id order by m.role = ''owner'' desc, m.user_id limit 1) where x.user_id is null', t);
  end loop;
end $$;
update public.agent_runs set told = true where not told and steps > 0
  and (status in ('done', 'waiting') or (status = 'closed' and summary !~ '^It (used all|reached its limit|ran out of time|stopped part)'));

-- It's always whoever made it. Nobody can make one in someone else's name.
create or replace function public.agent_owner() returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null then new.user_id := case when tg_op = 'INSERT' then auth.uid() else old.user_id end; end if;
  return new;
end $$;
drop trigger if exists agent_runs_owner on public.agent_runs;
create trigger agent_runs_owner before insert or update of user_id on public.agent_runs for each row execute function public.agent_owner();
drop trigger if exists agent_automations_owner on public.agent_automations;
create trigger agent_automations_owner before insert or update of user_id on public.agent_automations for each row execute function public.agent_owner();

create or replace function public.agent_told() returns trigger language plpgsql set search_path = '' as $$
begin new.told := true; return new; end $$;
drop trigger if exists agent_runs_told on public.agent_runs;
create trigger agent_runs_told before update of status on public.agent_runs for each row
  when (old.status = 'running' and new.status in ('done', 'waiting') and new.steps > 0) execute function public.agent_told();

-- ================================================================ what an agent can look up
-- Everything api/agent.js reads for a run. It works as the signed-in person, and only in the run's organisation.
create or replace function public.agent_read(p_run uuid, p_what text, p_arg jsonb default '{}') returns jsonb
language plpgsql stable set search_path = '' as $$
declare r public.agent_runs; box public.inbox; pr public.process_runs; since timestamptz;
begin
  if p_what = 'week' then
    return jsonb_build_object('pence', (select coalesce(sum(y.pence), 0) from public.agent_runs y where y.created_at > now() - interval '7 days'));
  end if;
  select * into r from public.agent_runs y where y.id = p_run and y.status = 'running';
  if r.id is null then return null; end if;

  if p_what = 'brief' then
    select * into box from public.inbox i where i.id = r.inbox_id;
    select * into pr from public.process_runs x where x.id = box.run_id;
    select greatest(m.forget_before, now() - interval '60 days') into since from public.agent_modes m where m.id = r.mode_id;
    since := coalesce(since, now() - interval '60 days');
    return jsonb_build_object(
      'step', case when pr.id is not null then jsonb_build_object('no', box.step_no, 'of', jsonb_array_length(pr.steps), 'title', box.title, 'number', pr.number,
        'process', (select i.title from public.items i where i.id = pr.process_id),
        'before', (select coalesce(jsonb_agg(jsonb_build_object('no', i.step_no, 'title', i.title, 'summary',
            (select y.summary from public.agent_runs y where y.inbox_id = i.id and y.status = 'done' order by y.created_at desc limit 1)) order by i.step_no), '[]')
          from public.inbox i where i.run_id = pr.id and i.step_no < box.step_no)) end,
      -- What it has told you in this mode. Not for a process step, which has to report in full each time.
      'told', case when pr.id is null then (select coalesce(jsonb_agg(jsonb_build_object('day', x.day, 'summary', x.summary) order by x.at desc), '[]') from (
          select (y.created_at at time zone 'Europe/London')::date as day, y.created_at as at, left(y.summary, 1200) as summary from public.agent_runs y
          where y.mode_id = r.mode_id and y.told and y.id <> r.id and y.created_at > since and y.inbox_id is distinct from coalesce(r.inbox_id, '00000000-0000-0000-0000-000000000000')
            and y.summary is not null order by y.created_at desc limit 10) x) end,
      -- Things you said no to, or haven't answered yet. A run that was asked again doesn't count: its next go does.
      'refused', (select coalesce(jsonb_agg(x.l), '[]') from (select distinct concat_ws(', ', a ->> 'label', a ->> 'detail') as l
          from public.agent_runs y cross join lateral jsonb_array_elements(y.actions) a
          where y.mode_id = r.mode_id and y.id <> r.id and y.created_at > since and a ->> 'kind' <> 'email'
            and (a ->> 'state' = 'no' or (y.status = 'closed' and a ->> 'state' is null
              and not exists (select 1 from public.agent_runs z where z.inbox_id = y.inbox_id and z.created_at > y.created_at))) limit 60) x),
      'unanswered', (select coalesce(jsonb_agg(x.l), '[]') from (select distinct concat_ws(', ', a ->> 'label', a ->> 'detail') as l
          from public.agent_runs y cross join lateral jsonb_array_elements(y.actions) a
          where y.mode_id = r.mode_id and y.id <> r.id and y.status in ('waiting', 'limit') and a ->> 'state' is null limit 60) x),
      'notes', (select coalesce(jsonb_agg(x.note order by x.at desc), '[]') from (
          select y.note, max(y.created_at) as at from public.agent_runs y where y.mode_id = r.mode_id and y.id <> r.id and y.note is not null and y.created_at > since
          group by y.note order by 2 desc limit 5) x));
  elsif p_what = 'money' then
    return jsonb_build_object(
      'open', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select m.id, m.kind, m.title, m.amount, m.due, m.repeat, m.subscription, m.budget_id from public.money m
        where m.org_id = r.org_id and not m.done limit 500) x),
      'past', (select coalesce(jsonb_agg(to_jsonb(x) order by x.done_on desc), '[]') from (select m.id, m.kind, m.title, m.amount, m.due, m.repeat, m.subscription, m.budget_id, m.done_on, m.from_bank from public.money m
        where m.org_id = r.org_id and m.done and m.done_on >= (p_arg ->> 'since')::date order by m.done_on desc limit 300) x),
      'bank', (select min(b.synced_at) from public.bank_accounts b where b.org_id = r.org_id and b.linked));
  elsif p_what = 'inbox' then
    return jsonb_build_object(
      'rows', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select i.id, i.title, i.note, i.due, i.bucket, i.queue_id, i.run_id, i.created_at from public.inbox i
        where i.org_id = r.org_id and not i.done order by i.created_at desc limit 300) x),
      'queues', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select q.id, q.name, q.bucket from public.queues q
        where not q.hidden and (q.org_id is null or q.org_id = r.org_id) order by q.position) x));
  elsif p_what = 'projects' then
    return jsonb_build_object(
      'items', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select i.id, i.title, i.type, i.status, i.start_on, i.end_on from public.items i where i.org_id = r.org_id and i.type <> 'process' limit 300) x),
      'tasks', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select i.title, i.due, i.done, i.project_id from public.inbox i where i.org_id = r.org_id and i.project_id is not null limit 500) x));
  elsif p_what = 'status' then
    return jsonb_build_object(
      'parts', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select c.id, c.title, c.status, c.details from public.components c where c.org_id = r.org_id limit 200) x),
      'tasks', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select t.component_id, t.title, t.lane, t.done from public.component_tasks t where t.org_id = r.org_id limit 500) x));
  -- One row, to check an id the agent gave is real.
  elsif p_what = 'one_money' then
    return (select jsonb_build_object('id', m.id, 'title', m.title, 'amount', m.amount, 'kind', m.kind, 'done_on', m.done_on) from public.money m where m.id = (p_arg ->> 'id')::uuid and m.org_id = r.org_id);
  elsif p_what = 'one_task' then
    return (select jsonb_build_object('id', i.id, 'title', i.title, 'run_id', i.run_id) from public.inbox i where i.id = (p_arg ->> 'id')::uuid and i.org_id = r.org_id);
  elsif p_what = 'one_queue' then
    return (select jsonb_build_object('id', q.id, 'name', q.name) from public.queues q where q.id = (p_arg ->> 'id')::uuid and (q.org_id is null or q.org_id = r.org_id));
  end if;
  raise exception 'Unknown thing to read';
end $$;
revoke all on function public.agent_read(uuid, text, jsonb) from public, anon;
grant execute on function public.agent_read(uuid, text, jsonb) to authenticated;

-- As in the agents SQL, but each person's automations are only started by them, signed in or in the background.
create or replace function public.fire_automations() returns int language plpgsql set search_path = '' as $$
declare a public.agent_automations; due boolean; n int := 0; moment timestamptz := now();
begin
  -- A run whose server stopped answering doesn't stay "running" for ever.
  perform public.finish_agent_run(r.id, 'failed', 'It stopped part way through. Try again.', r.log, '[]', r.steps, r.pence)
    from public.agent_runs r where r.status = 'running' and r.started_at < moment - interval '10 minutes';
  -- One nothing has picked up for a day is dropped, so old work never starts by surprise. A process step stays in its queue for you.
  update public.agent_runs r set status = 'closed', updated_at = moment where r.status = 'queued' and r.created_at < moment - interval '1 day';
  for a in select * from public.agent_automations x where x.enabled and x.user_id = auth.uid() for update skip locked loop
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

-- ================================================================ the background
create table if not exists public.agent_config (
  id boolean primary key default true check (id),
  secret text not null default gen_random_uuid()::text || gen_random_uuid()::text
);
insert into public.agent_config default values on conflict (id) do nothing;
alter table public.agent_config enable row level security;
revoke all on public.agent_config from anon, authenticated;

-- The jobs the background can do. It belongs to `authenticated`, so the database's access rules apply inside it exactly as they do in the app.
create or replace function public.desk_job(p_job text, p_arg jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare out jsonb;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_job = 'fire' then return to_jsonb(public.fire_automations());
  elsif p_job = 'take' then select to_jsonb(t) into out from public.take_agent_run((p_arg ->> 'run')::uuid) t; return out;
  elsif p_job = 'read' then return public.agent_read((p_arg ->> 'run')::uuid, p_arg ->> 'what', coalesce(p_arg -> 'arg', '{}'));
  elsif p_job = 'finish' then
    select to_jsonb(t) into out from public.finish_agent_run((p_arg ->> 'p_run')::uuid, p_arg ->> 'p_status', p_arg ->> 'p_summary', p_arg -> 'p_log', p_arg -> 'p_actions',
      (p_arg ->> 'p_steps')::int, (p_arg ->> 'p_pence')::numeric, (p_arg ->> 'p_wants')::uuid) t;
    return case when out ->> 'id' is not null then out end;
  elsif p_job = 'bank_sync' then perform public.bank_sync((p_arg ->> 'p_account')::uuid, (p_arg ->> 'p_balance')::numeric, p_arg -> 'p_txs'); return '{}';
  elsif p_job = 'bank_problem' then update public.bank_accounts b set problem = left(p_arg ->> 'problem', 300) where b.id = (p_arg ->> 'account')::uuid; return '{}';
  end if;
  raise exception 'Unknown job';
end $$;
revoke all on function public.desk_job(text, jsonb) from public, anon;
do $$ begin
  execute format('grant execute on function public.desk_job(text, jsonb) to %I', current_user);
  grant create on schema public to authenticated; -- needed for a moment, to hand the function over
  alter function public.desk_job(text, jsonb) owner to authenticated;
  revoke create on schema public from authenticated;
end $$;

-- Does a job as one person.
create or replace function public.desk_as(p_user uuid, p_job text, p_arg jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return null; end if;
  perform set_config('request.jwt.claim.sub', p_user::text, true), set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  return public.desk_job(p_job, p_arg);
end $$;

-- Used by /api/agent and /api/bank only: they have to give the secret.
create or replace function public.desk(p_secret text, p_user uuid, p_job text, p_arg jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.agent_runs; q jsonb; out jsonb;
begin
  if p_secret is distinct from (select c.secret from public.agent_config c) then return null; end if;
  -- The next run waiting its turn, with whose it is.
  if p_job = 'next' then
    for r in select * from public.agent_runs y where y.status = 'queued' and y.user_id is not null order by y.created_at limit 20 loop
      q := public.desk_as(r.user_id, 'take', jsonb_build_object('run', r.id));
      if q is not null then return jsonb_build_object('run', q, 'user', r.user_id, 'email', (select u.email from auth.users u where u.id = r.user_id)); end if;
    end loop;
    return '{}';
  end if;
  -- The bank accounts agent_tick has just asked for, each with someone who can update it.
  if p_job = 'bank' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'external_id', b.external_id, 'name', b.name, 'from_on', b.from_on, 'synced_at', b.synced_at, 'user', w.user_id, 'email', w.email)), '[]')
      from public.bank_accounts b cross join lateral (select m.user_id, u.email from public.org_members m join auth.users u on u.id = m.user_id
        where m.org_id = b.org_id order by m.role = 'owner' desc, m.user_id limit 1) w
      where b.linked and b.asked_at > now() - interval '5 minutes');
  end if;
  out := public.desk_as(p_user, p_job, p_arg);
  -- You aren't there to see it, so tell you.
  if p_job = 'finish' and out ->> 'status' in ('waiting', 'limit', 'failed') and exists (select 1 from public.notify_prefs n where n.user_id = p_user and n.agents) then
    perform public.notify_add(p_user, array['agent:' || (out ->> 'id')], (out ->> 'agent_name') || case out ->> 'status' when 'failed' then ' couldn''t finish' when 'limit' then ' stopped at its limit' else ' needs you' end,
      coalesce(out ->> 'summary', ''), '/more/agents?view=activity', 43200);
    perform public.push_send();
  end if;
  return out;
end $$;

-- Once a minute.
create or replace function public.agent_tick() returns void language plpgsql security definer set search_path = '' as $$
declare u uuid; c public.agent_config; site text; n int;
begin
  if not pg_try_advisory_xact_lock(hashtext('agent_tick')) then return; end if;
  for u in select a.user_id from public.agent_automations a where a.enabled and a.user_id is not null
           union select r.user_id from public.agent_runs r where r.status in ('queued', 'running') and r.user_id is not null loop
    -- One person's problem never stops anyone else's.
    begin perform public.desk_as(u, 'fire', '{}'); exception when others then raise warning 'agent_tick: %', sqlerrm; end;
  end loop;
  select * into c from public.agent_config;
  select regexp_replace(p.url, '/api/push$', '') into site from public.push_config p;
  -- Each call does one run, so ask for as many as are waiting, up to three at a time.
  select least(count(*), 3) into n from public.agent_runs r where r.status = 'queued' and r.user_id is not null;
  for i in 1..n loop
    perform net.http_post(url := site || '/api/agent', body := jsonb_build_object('secret', c.secret), headers := '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds := 8000);
  end loop;
  -- Bank accounts, every six hours. One that has a problem is tried again each hour.
  update public.bank_accounts b set asked_at = now() where b.linked and (b.synced_at is null or b.synced_at < now() - interval '6 hours') and (b.asked_at is null or b.asked_at < now() - interval '1 hour');
  if found then
    perform net.http_post(url := site || '/api/bank', body := jsonb_build_object('secret', c.secret), headers := '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds := 8000);
  end if;
end $$;

revoke all on function public.desk_as(uuid, text, jsonb), public.desk(text, uuid, text, jsonb), public.agent_tick() from public, anon, authenticated;
grant execute on function public.desk(text, uuid, text, jsonb) to anon, authenticated;

select cron.schedule('agent-tick', '* * * * *', 'select public.agent_tick()');

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
