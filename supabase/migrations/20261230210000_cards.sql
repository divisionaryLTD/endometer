-- Cards: coloured notifications in the corner of the app, listed in the panel behind the logo, and tasks for things that need fixing.
-- Run in the ENDOMETER project, after the agents while closed SQL: SQL Editor → New query → paste → Run. Safe to run again.
-- It replaces notify_collect() and push_tick() from the notifications SQL, and desk() and desk_as() from the agents while closed SQL,
-- so if you ever run either of those again, run this one after it.
--
-- How it works: a card is a row in `notifications`. Triggers on agent runs, process runs and bank accounts write them, wherever the
-- change came from. `ref` says what a card is about, so a blue one turns green or red in place instead of a second one appearing.

do $$ begin
  if to_regclass('public.organisations') is null then raise exception 'This looks like the wrong project. Run it in the ENDOMETER project.'; end if;
  if to_regclass('public.agent_config') is null then raise exception 'Run supabase/migrations/20261230190000_agents_background.sql first, then this one again.'; end if;
end $$;

-- ================================================================ tables
do $$ begin
  -- What's there already is history, so it starts off dismissed.
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'notifications' and column_name = 'dismissed_at') then
    alter table public.notifications add column dismissed_at timestamptz;
    alter table public.notifications add column at timestamptz;
    update public.notifications set dismissed_at = created_at, at = created_at;
  end if;
  -- Problems used to come under Agents, so they keep whatever you'd chosen there.
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'notify_prefs' and column_name = 'breaks') then
    alter table public.notify_prefs add column breaks boolean not null default true;
    update public.notify_prefs set breaks = agents;
  end if;
end $$;
alter table public.notifications alter column at set default now();
alter table public.notifications alter column at set not null;                                  -- when it last changed
alter table public.notifications add column if not exists kind text not null default 'plain' check (kind in ('busy', 'good', 'bad', 'plain'));
alter table public.notifications add column if not exists ref text;                             -- what it's about: agent:, process: or bank: and an id
alter table public.notifications add column if not exists org_id uuid references public.organisations (id) on delete cascade;
alter table public.notifications add column if not exists go text;                              -- the words on its button
create unique index if not exists notifications_ref_idx on public.notifications (user_id, ref);

alter table public.notify_prefs add column if not exists starts boolean not null default false;    -- these are for your devices, like the others
alter table public.notify_prefs add column if not exists finishes boolean not null default false;
alter table public.notify_prefs add column if not exists corner jsonb not null default '{}';       -- { bills: false } = no card. The defaults are in notify_corner()
alter table public.notify_prefs add column if not exists to_inbox jsonb not null default '{}';     -- { bills: true } = add a task. The defaults are in notify_inbox()

-- What a task Endometer added is about (bank:, money: or launch: and an id), so it can be ticked off when that's sorted.
alter table public.inbox add column if not exists about text;
create index if not exists inbox_about_idx on public.inbox (about) where about is not null and not done;

-- You can dismiss your own, and change nothing else.
grant update (dismissed_at) on public.notifications to authenticated;
drop policy if exists "own notifications dismiss" on public.notifications;
create policy "own notifications dismiss" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ================================================================ making a card
-- Problems always show. Everything else does unless you've switched it off, apart from the summary.
create or replace function public.notify_corner(p public.notify_prefs, p_what text) returns boolean language sql immutable set search_path = '' as $$
  select p_what = 'breaks' or coalesce((p.corner ->> p_what)::boolean, p_what <> 'summary')
$$;
create or replace function public.notify_inbox(p public.notify_prefs, p_what text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce((p.to_inbox ->> p_what)::boolean, p_what = 'owed')
$$;
create or replace function public.notify_device(p public.notify_prefs, p_what text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce((to_jsonb(p) ->> p_what)::boolean, false)
$$;

-- Tells one person something: a card, and their devices too if they want that.
-- p_what is the choice it comes under. p_push is false when they're in the app, as they can already see it.
create or replace function public.notify_tell(u uuid, p_what text, p_kind text, p_ref text, p_keys text[], p_title text, p_body text, p_url text, p_go text, p_org uuid, p_ttl int, p_push boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.notify_prefs; n uuid; corner boolean; device boolean;
begin
  if u is null then return; end if;
  insert into public.notify_prefs (user_id) values (u) on conflict (user_id) do nothing;
  select * into p from public.notify_prefs x where x.user_id = u;
  corner := public.notify_corner(p, p_what);
  device := p_push and public.notify_device(p, p_what);
  -- Already there: it changes in place, and comes back if it had been dismissed.
  if p_ref is not null then
    update public.notifications x set kind = p_kind, title = left(p_title, 120), body = left(coalesce(p_body, ''), 300), url = p_url, go = p_go, org_id = p_org,
      at = now(), dismissed_at = case when corner then null else now() end where x.user_id = u and x.ref = p_ref returning x.id into n;
  end if;
  -- One with keys is always kept, as they say what's been covered.
  if n is null and (corner or device or cardinality(p_keys) > 0) then
    insert into public.notifications (user_id, keys, kind, ref, title, body, url, go, org_id, dismissed_at)
    values (u, p_keys, p_kind, p_ref, left(p_title, 120), left(coalesce(p_body, ''), 300), p_url, p_go, p_org, case when corner then null else now() end) returning id into n;
  end if;
  if device then
    insert into public.push_outbox (device_id, payload, ttl)
      select d.id, jsonb_build_object('id', n, 'title', left(p_title, 120), 'body', left(coalesce(p_body, ''), 300), 'url', p_url), p_ttl from public.push_devices d where d.user_id = u;
    perform public.push_send();
  end if;
end $$;

create or replace function public.notify_drop(p_ref text) returns void language sql security definer set search_path = '' as $$
  update public.notifications n set dismissed_at = now() where n.ref = p_ref and n.dismissed_at is null
$$;

-- Set by desk_as() below: this is happening in the background, so nobody is looking.
create or replace function public.notify_away() returns boolean language sql stable set search_path = '' as $$
  select coalesce(current_setting('endometer.away', true), '') = '1'
$$;

-- Adds a task once. If there's an open one about the same thing, that will do.
create or replace function public.notify_task(p_org uuid, p_about text, p_title text, p_note text, p_due text, p_bucket text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.inbox i where i.about = p_about and not i.done) then return; end if;
  insert into public.inbox (org_id, title, note, due, bucket, about, by_agent) values (p_org, p_title, p_note, p_due, p_bucket, p_about, true); -- by_agent, so it never sets off an automation
end $$;

-- ================================================================ agents
-- A card should never stop the thing it's about, so a problem here is only noted in the logs.
create or replace function public.agent_card() returns trigger language plpgsql security definer set search_path = '' as $$
declare ref text := 'agent:' || new.id; url text := '/more/agents?view=activity&run=' || new.id; away boolean := public.notify_away();
begin
  if new.status = 'running' then
    perform public.notify_tell(new.user_id, 'starts', 'busy', ref, '{}', new.agent_name || ' is running', 'In ' || (new.mode ->> 'title'), url, 'View run', new.org_id, 3600, away);
  elsif new.status = 'done' and old.status = 'running' then
    perform public.notify_tell(new.user_id, 'finishes', 'good', ref, '{}', new.agent_name || ' has finished', new.summary, url, 'View run', new.org_id, 43200, away);
  elsif new.status = 'waiting' then
    perform public.notify_tell(new.user_id, 'agents', 'good', ref, '{}', new.agent_name || ' needs you', new.summary, url, 'Review', new.org_id, 43200, away);
  elsif new.status in ('limit', 'failed') then
    perform public.notify_tell(new.user_id, 'breaks', 'bad', ref, '{}', new.agent_name || case new.status when 'failed' then ' couldn''t finish' else ' stopped at its limit' end, new.summary, url, 'See why', new.org_id, 43200, away);
  elsif new.status in ('done', 'closed') then perform public.notify_drop(ref); -- you've dealt with it
  end if;
  return null;
exception when others then raise warning 'agent_card: %', sqlerrm; return null;
end $$;
drop trigger if exists agent_runs_card on public.agent_runs;
create trigger agent_runs_card after update of status on public.agent_runs for each row when (new.status is distinct from old.status) execute function public.agent_card();

-- ================================================================ processes
create or replace function public.process_card() returns trigger language plpgsql security definer set search_path = '' as $$
declare ref text := 'process:' || new.id; total int := jsonb_array_length(new.steps); name text; now_on text; url text := '/?see=processes&open=' || new.process_id;
begin
  select i.title || ' #' || new.number into name from public.items i where i.id = new.process_id;
  now_on := 'Step ' || new.step || ' of ' || total || ': ' || coalesce(new.steps -> (new.step - 1) ->> 'title', '');
  if new.status = 'running' and (tg_op = 'INSERT' or old.status <> 'running') then
    perform public.notify_tell(new.created_by, 'starts', 'busy', ref, '{}', name || ' is running', now_on, url, 'View process', new.org_id, 3600, public.notify_away());
  elsif tg_op = 'INSERT' then return null;
  elsif new.status = 'done' and old.status <> 'done' then
    perform public.notify_tell(new.created_by, 'finishes', 'good', ref, '{}', name || ' is done', case total when 1 then 'Its step is finished' when 2 then 'Both steps finished' else 'All ' || total || ' steps finished' end, url, 'View process', new.org_id, 43200, public.notify_away());
  elsif new.status = 'stopped' then perform public.notify_drop(ref);
  elsif new.step <> old.step then update public.notifications n set body = left(now_on, 300) where n.ref = 'process:' || new.id and n.kind = 'busy'; -- quietly
  end if;
  return null;
exception when others then raise warning 'process_card: %', sqlerrm; return null;
end $$;
drop trigger if exists process_runs_card on public.process_runs;
create trigger process_runs_card after insert or update of status, step on public.process_runs for each row execute function public.process_card();

-- ================================================================ the bank feed
-- Something you have to fix is a card and a task straight away. One that says to try again usually clears by itself, so it waits a day.
create or replace function public.bank_card() returns trigger language plpgsql security definer set search_path = '' as $$
declare r text := 'bank:' || new.id; u uuid; told boolean := exists (select 1 from public.notifications n where n.ref = 'bank:' || new.id and n.kind = 'bad');
begin
  if not new.linked then
    perform public.notify_drop(r);
    delete from public.inbox i where i.about = r and not i.done;
  elsif new.problem is not null and not told and (new.problem !~* 'try again' or coalesce(new.synced_at, new.created_at) < now() - interval '1 day') then
    for u in select m.user_id from public.org_members m where m.org_id = new.org_id loop
      perform public.notify_tell(u, 'breaks', 'bad', r, '{}', new.name || ' has stopped updating', new.problem, '/more/integrations', 'Fix it', new.org_id, 43200, public.notify_away());
    end loop;
    perform public.notify_task(new.org_id, r, 'Fix the bank feed for ' || new.name, new.problem, null, 'attention');
  elsif new.problem is null and told and new.synced_at is distinct from old.synced_at then
    for u in select n.user_id from public.notifications n where n.ref = r loop
      perform public.notify_tell(u, 'finishes', 'good', r, '{}', new.name || ' is updating again', 'Its task is ticked off', '/?see=money', 'Open Money', new.org_id, 43200, false);
    end loop;
    update public.inbox i set done = true, updated_at = now() where i.about = r and not i.done;
  end if;
  return null;
exception when others then raise warning 'bank_card: %', sqlerrm; return null;
end $$;
drop trigger if exists bank_accounts_card on public.bank_accounts;
create trigger bank_accounts_card after update of problem, synced_at, linked on public.bank_accounts for each row execute function public.bank_card();

-- A task about a payment or a launch is ticked off when that's done, and goes if it's deleted.
create or replace function public.task_sorted() returns trigger language plpgsql security definer set search_path = '' as $$
declare r text := tg_argv[0] || ':' || old.id;
begin
  if tg_op = 'DELETE' then delete from public.inbox i where i.about = r and not i.done;
  else update public.inbox i set done = true, updated_at = now() where i.about = r and not i.done; end if;
  return null;
end $$;
drop trigger if exists money_task_done on public.money;
create trigger money_task_done after update of done on public.money for each row when (new.done and not old.done) execute function public.task_sorted('money');
drop trigger if exists money_task_gone on public.money;
create trigger money_task_gone after delete on public.money for each row execute function public.task_sorted('money');
drop trigger if exists launch_task_done on public.launches;
create trigger launch_task_done after update of live on public.launches for each row when (new.live and not old.live) execute function public.task_sorted('launch');
drop trigger if exists launch_task_gone on public.launches;
create trigger launch_task_gone after delete on public.launches for each row execute function public.task_sorted('launch');

-- ================================================================ once a day
-- As in the notifications SQL, but each can also be a card and a task, and it no longer needs a device to be turned on.
create or replace function public.notify_collect(p public.notify_prefs) returns void
language plpgsql security definer set search_path = public as $$
declare
  local timestamp := now() at time zone p.tz;
  today date := local::date;
  starts timestamp := local::date + p.daily_time;
  ids uuid[]; ks text[]; t text; b text; n int; a int; q int; w int; x record;
begin
  -- Everything here is by the day, so it all goes out together at the chosen time.
  if local < starts or local >= starts + interval '30 minutes' then return; end if;
  select array_agg(o.id) into ids from organisations o join org_members m on m.org_id = o.id and m.user_id = p.user_id where not o.hidden;
  if ids is null then return; end if;

  if (p.summary or notify_corner(p, 'summary')) and not notify_sent(p.user_id, 'summary:' || today) then
    select count(*) filter (where queue_id is null and bucket = 'attention'), count(*) filter (where queue_id is not null),
           count(*) filter (where queue_id is null and bucket = 'waiting')
      into a, q, w from inbox where org_id = any (ids) and not done;
    if a + q + w > 0 then
      perform notify_tell(p.user_id, 'summary', 'plain', null, array['summary:' || today], 'Today in Endometer', concat_ws(' · ',
        case when a > 0 then a || ' in your inbox' end, case when q > 0 then q || ' in queues' end, case when w > 0 then w || ' waiting on others' end), '/?see=inbox', 'Open inbox', null, 14400, true);
    end if;
  end if;

  -- Bills coming up. Each one is mentioned once.
  if p.bills or notify_corner(p, 'bills') or notify_inbox(p, 'bills') then
    select count(*), array_agg('bill:' || id || ':' || due), min(title || ' due ' || case due - today when 0 then 'today' when 1 then 'tomorrow' else to_char(due, 'FMDy FMDD Mon') end),
           case when count(*) = 1 then min('£' || to_char(amount, 'FM999,999,990.00') || ' · ' || org)
                else string_agg(title || ' £' || to_char(amount, 'FM999,999,990.00'), ', ' order by due, title) end
      into n, ks, t, b
      from (select m.id, m.title, m.amount, m.due, o.name as org from money m join organisations o on o.id = m.org_id
            where m.org_id = any (ids) and m.kind = 'bill' and not m.done and m.due between today and today + p.bill_days
              and not notify_sent(p.user_id, 'bill:' || m.id || ':' || m.due)) y;
    if n > 0 then
      if notify_inbox(p, 'bills') then
        for x in select m.* from money m where 'bill:' || m.id || ':' || m.due = any (ks) loop
          perform notify_task(x.org_id, 'money:' || x.id, 'Pay ' || x.title, '£' || to_char(x.amount, 'FM999,999,990.00'), to_char(x.due, 'FMDy FMDD Mon'), 'attention');
        end loop;
      end if;
      perform notify_tell(p.user_id, 'bills', 'plain', null, ks, case when n = 1 then t else n || ' bills coming up' end, b, '/?see=money', 'Open Money', null, 43200, true);
    end if;
  end if;

  -- Money you were expecting by today.
  if p.owed or notify_corner(p, 'owed') or notify_inbox(p, 'owed') then
    select count(*), array_agg('owed:' || id || ':' || due), min(title || case when due = today then ' expected today' else ' is overdue' end),
           case when count(*) = 1 then min('£' || to_char(amount, 'FM999,999,990.00') || ' · ' || org)
                else string_agg(title || ' £' || to_char(amount, 'FM999,999,990.00'), ', ' order by due, title) end
      into n, ks, t, b
      from (select m.id, m.title, m.amount, m.due, o.name as org from money m join organisations o on o.id = m.org_id
            where m.org_id = any (ids) and m.kind = 'owed' and not m.done and m.due between today - 14 and today
              and not notify_sent(p.user_id, 'owed:' || m.id || ':' || m.due)) y;
    if n > 0 then
      if notify_inbox(p, 'owed') then
        for x in select m.* from money m where 'owed:' || m.id || ':' || m.due = any (ks) loop
          perform notify_task(x.org_id, 'money:' || x.id, 'Check for payment: ' || x.title, '£' || to_char(x.amount, 'FM999,999,990.00'), to_char(x.due, 'FMDy FMDD Mon'), 'attention');
        end loop;
      end if;
      perform notify_tell(p.user_id, 'owed', 'plain', null, ks, case when n = 1 then t else n || ' payments to check for' end, b, '/?see=money', 'Open Money', null, 43200, true);
    end if;
  end if;

  -- Launches planned for today.
  if p.launches or notify_corner(p, 'launches') or notify_inbox(p, 'launches') then
    select count(*), array_agg('launch:' || id || ':' || go_live), min(title || ' goes live today'),
           case when count(*) = 1 then min(org) else string_agg(title, ', ' order by title) end
      into n, ks, t, b
      from (select l.id, l.title, l.go_live, o.name as org from launches l join organisations o on o.id = l.org_id
            where l.org_id = any (ids) and not l.live and l.go_live = today
              and not notify_sent(p.user_id, 'launch:' || l.id || ':' || l.go_live)) y;
    if n > 0 then
      if notify_inbox(p, 'launches') then
        for x in select l.* from launches l where 'launch:' || l.id || ':' || l.go_live = any (ks) loop
          perform notify_task(x.org_id, 'launch:' || x.id, 'Put live: ' || x.title, null, 'Today', 'attention');
        end loop;
      end if;
      perform notify_tell(p.user_id, 'launches', 'plain', null, ks, case when n = 1 then t else n || ' launches today' end, b, '/more/apps/launch', 'Open Launch', null, 43200, true);
    end if;
  end if;
end $$;

-- Once a minute.
create or replace function public.push_tick() returns void
language plpgsql security definer set search_path = public as $$
declare p notify_prefs;
begin
  if not pg_try_advisory_xact_lock(hashtext('push_tick')) then return; end if;
  insert into notify_prefs (user_id) select distinct m.user_id from org_members m where not exists (select 1 from notify_prefs x where x.user_id = m.user_id) on conflict do nothing;
  for p in select * from notify_prefs loop
    -- One person's problem never stops anyone else's notifications.
    begin perform notify_collect(p); exception when others then raise warning 'notify_collect: %', sqlerrm; end;
  end loop;
  delete from push_outbox where created_at < now() - interval '1 hour';
  -- Ones still going, or still broken, are kept however old they are.
  delete from notifications where at < now() - interval '30 days' and (dismissed_at is not null or kind in ('good', 'plain')) and not (kind = 'bad' and ref like 'bank:%');
  perform push_send();
end $$;

-- ================================================================ the background
-- As in the agents while closed SQL, but the triggers above do the telling. Doing a job this way is what makes it "in the background".
create or replace function public.desk_as(p_user uuid, p_job text, p_arg jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return null; end if;
  perform set_config('request.jwt.claim.sub', p_user::text, true), set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true),
    set_config('endometer.away', '1', true);
  return public.desk_job(p_job, p_arg);
end $$;

create or replace function public.desk(p_secret text, p_user uuid, p_job text, p_arg jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.agent_runs; q jsonb;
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
  return public.desk_as(p_user, p_job, p_arg);
end $$;

-- Only the database itself uses these.
do $$
declare f text;
begin
  foreach f in array array['notify_corner(public.notify_prefs, text)', 'notify_inbox(public.notify_prefs, text)', 'notify_device(public.notify_prefs, text)',
    'notify_tell(uuid, text, text, text, text[], text, text, text, text, uuid, int, boolean)', 'notify_drop(text)', 'notify_away()', 'notify_task(uuid, text, text, text, text, text)',
    'agent_card()', 'process_card()', 'bank_card()', 'task_sorted()', 'notify_collect(public.notify_prefs)', 'push_tick()', 'desk_as(uuid, text, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
