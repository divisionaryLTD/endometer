-- Notifications: push notifications to the Mac Dock app, browsers and phones (More → Notifications).
-- Run in the ENDOMETER Supabase project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.
--
-- How it works: once a minute the database looks for anything due (notify_collect), saves it in `notifications`, puts a
-- copy for each device in `push_outbox`, and calls https://www.endometer.com/api/push. That function collects the outbox and delivers it.

do $$ begin
  if to_regclass('public.money') is null or to_regclass('public.launches') is null or to_regclass('public.queues') is null then
    raise exception 'This looks like the wrong project, or an earlier migration is missing. Run it in the ENDOMETER project, after the others.';
  end if;
end $$;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ================================================================ tables
-- The devices that have notifications turned on.
create table if not exists public.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (length(endpoint) <= 2000
    and endpoint ~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'),
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 100),
  label text not null default 'Device' check (length(label) <= 60),
  last_status int,                              -- the push service's last answer: 201 is delivered
  last_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists push_devices_user_idx on public.push_devices (user_id);

-- What each person wants to be told about, and when. Times are in their own time zone.
create table if not exists public.notify_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  daily_time time not null default '08:30',
  summary boolean not null default true,
  bills boolean not null default true,
  bill_days int not null default 1 check (bill_days in (0, 1, 3, 7)),                 -- days before a bill is due
  owed boolean not null default true,
  launches boolean not null default true,
  tz text not null default 'Europe/London' check (length(tz) <= 60),
  updated_at timestamptz not null default now()
);

-- Everything sent, kept for 30 days. `keys` says what each one covered, so nothing is sent twice.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  keys text[] not null default '{}',
  title text not null,
  body text not null default '',
  url text not null default '/',
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

-- Private: waiting to be delivered, and the keys that sign each push. The app can't read either.
create table if not exists public.push_outbox (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.push_devices (id) on delete cascade,
  payload jsonb not null,
  ttl int not null default 3600,                -- how long to keep trying if the device is asleep, in seconds
  created_at timestamptz not null default now()
);
create table if not exists public.push_config (
  id boolean primary key default true check (id),
  url text not null,
  secret text not null default gen_random_uuid()::text || gen_random_uuid()::text,
  vapid_public text,
  vapid_private text
);
insert into public.push_config (url) values ('https://www.endometer.com/api/push') on conflict (id) do update set url = excluded.url;

-- ================================================================ access
alter table public.push_devices enable row level security;
alter table public.notify_prefs enable row level security;
alter table public.notifications enable row level security;
alter table public.push_outbox enable row level security;
alter table public.push_config enable row level security;
revoke all on public.push_devices, public.notify_prefs, public.notifications, public.push_outbox, public.push_config from anon, authenticated;

drop policy if exists "own push_devices read" on public.push_devices;
create policy "own push_devices read" on public.push_devices for select to authenticated using (user_id = auth.uid());
drop policy if exists "own push_devices delete" on public.push_devices;
create policy "own push_devices delete" on public.push_devices for delete to authenticated using (user_id = auth.uid());
drop policy if exists "own notify_prefs" on public.notify_prefs;
create policy "own notify_prefs" on public.notify_prefs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own notifications" on public.notifications;
create policy "own notifications" on public.notifications for select to authenticated using (user_id = auth.uid());
grant select (id, user_id, endpoint, label, last_status, last_at, created_at), delete on public.push_devices to authenticated;
grant select, insert, update on public.notify_prefs to authenticated;
grant select on public.notifications to authenticated;

-- ================================================================ used by the app
-- The public signing key. The first device to turn notifications on makes the pair; after that it never changes.
create or replace function public.push_key(p_public text default null, p_private text default null) returns text
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_public is not null then
    if p_public !~ '^[A-Za-z0-9_-]{87}$' or p_private is null or p_private !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'Not a valid key'; end if;
    update push_config set vapid_public = p_public, vapid_private = p_private where vapid_public is null;
  end if;
  return (select vapid_public from push_config);
end $$;

-- Turns notifications on for a device, or moves it to whoever is signed in there now.
create or replace function public.push_register(p_endpoint text, p_p256dh text, p_auth text, p_label text, p_tz text) returns uuid
language plpgsql security definer set search_path = public as $$
declare d uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into push_devices (user_id, endpoint, p256dh, auth, label) values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_label, 60))
    on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth, label = excluded.label
    returning id into d;
  insert into notify_prefs (user_id, tz) values (auth.uid(), left(p_tz, 60)) on conflict (user_id) do nothing;
  return d;
end $$;

-- ================================================================ sending
create or replace function public.notify_add(u uuid, p_keys text[], p_title text, p_body text, p_url text, p_ttl int) returns void
language plpgsql security definer set search_path = public as $$
declare n uuid;
begin
  insert into notifications (user_id, keys, title, body, url) values (u, p_keys, left(p_title, 120), left(p_body, 300), p_url) returning id into n;
  insert into push_outbox (device_id, payload, ttl)
    select d.id, jsonb_build_object('id', n, 'title', left(p_title, 120), 'body', left(p_body, 300), 'url', p_url), p_ttl
    from push_devices d where d.user_id = u;
end $$;

create or replace function public.push_send() returns void
language plpgsql security definer set search_path = public as $$
declare c push_config;
begin
  if not exists (select 1 from push_outbox) then return; end if;
  select * into c from push_config;
  perform net.http_post(url := c.url, body := jsonb_build_object('secret', c.secret),
    headers := '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds := 20000);
end $$;

-- "Send a test" in the app. It goes the same way as a real one.
create or replace function public.push_test() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from push_devices where user_id = auth.uid()) then raise exception 'Turn notifications on first.'; end if;
  if exists (select 1 from notifications where user_id = auth.uid() and keys = '{test}' and created_at > now() - interval '10 seconds') then
    raise exception 'Wait a few seconds before sending another test.';
  end if;
  perform notify_add(auth.uid(), '{test}', 'Test from Endometer', 'Notifications are working on this device.', '/more/notifications', 600);
  perform push_send();
end $$;

-- Used by /api/push only: it has to give the secret. Hands over what's waiting, each one once.
create or replace function public.push_claim(p_secret text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c push_config; m jsonb;
begin
  select * into c from push_config;
  if p_secret is distinct from c.secret then return null; end if;
  with gone as (
    delete from push_outbox where id in (select id from push_outbox order by created_at limit 100 for update skip locked) returning *
  )
  select coalesce(jsonb_agg(jsonb_build_object('device', d.id, 'endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth, 'payload', g.payload, 'ttl', g.ttl)
    order by g.created_at), '[]') into m from gone g join push_devices d on d.id = g.device_id;
  return jsonb_build_object('public', c.vapid_public, 'private', c.vapid_private, 'messages', m);
end $$;

-- Used by /api/push only. Records how each delivery went, and drops devices that have turned notifications off (404 or 410).
create or replace function public.push_report(p_secret text, p_results jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_secret is distinct from (select secret from push_config) then return; end if;
  delete from push_devices d using jsonb_to_recordset(p_results) as r(device uuid, status int) where d.id = r.device and r.status in (404, 410);
  update push_devices d set last_status = r.status, last_at = now() from jsonb_to_recordset(p_results) as r(device uuid, status int) where d.id = r.device;
end $$;

-- ================================================================ what's due
create or replace function public.notify_sent(u uuid, k text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.notifications n where n.user_id = u and k = any (n.keys))
$$;

create or replace function public.notify_collect(p public.notify_prefs) returns void
language plpgsql security definer set search_path = public as $$
declare
  local timestamp := now() at time zone p.tz;
  today date := local::date;
  starts timestamp := local::date + p.daily_time;
  ids uuid[]; ks text[]; t text; b text; n int; a int; q int; w int;
begin
  -- Everything here is by the day, so it all goes out together at the chosen time.
  if local < starts or local >= starts + interval '30 minutes' then return; end if;
  select array_agg(o.id) into ids from organisations o join org_members m on m.org_id = o.id and m.user_id = p.user_id where not o.hidden;
  if ids is null then return; end if;

  if p.summary and not notify_sent(p.user_id, 'summary:' || today) then
    select count(*) filter (where queue_id is null and bucket = 'attention'), count(*) filter (where queue_id is not null),
           count(*) filter (where queue_id is null and bucket = 'waiting')
      into a, q, w from inbox where org_id = any (ids) and not done;
    if a + q + w > 0 then
      perform notify_add(p.user_id, array['summary:' || today], 'Today in Endometer', concat_ws(' · ',
        case when a > 0 then a || ' in your inbox' end, case when q > 0 then q || ' in queues' end, case when w > 0 then w || ' waiting on others' end), '/', 14400);
    end if;
  end if;

  -- Bills coming up. Each one is mentioned once.
  if p.bills then
    select count(*), array_agg('bill:' || id || ':' || due), min(title || ' due ' || case due - today when 0 then 'today' when 1 then 'tomorrow' else to_char(due, 'FMDy FMDD Mon') end),
           case when count(*) = 1 then min('£' || to_char(amount, 'FM999,999,990.00') || ' · ' || org)
                else string_agg(title || ' £' || to_char(amount, 'FM999,999,990.00'), ', ' order by due, title) end
      into n, ks, t, b
      from (select m.id, m.title, m.amount, m.due, o.name as org from money m join organisations o on o.id = m.org_id
            where m.org_id = any (ids) and m.kind = 'bill' and not m.done and m.due between today and today + p.bill_days
              and not notify_sent(p.user_id, 'bill:' || m.id || ':' || m.due)) x;
    if n > 0 then perform notify_add(p.user_id, ks, case when n = 1 then t else n || ' bills coming up' end, b, '/', 43200); end if;
  end if;

  -- Money you were expecting by today.
  if p.owed then
    select count(*), array_agg('owed:' || id || ':' || due), min(title || case when due = today then ' expected today' else ' is overdue' end),
           case when count(*) = 1 then min('£' || to_char(amount, 'FM999,999,990.00') || ' · ' || org)
                else string_agg(title || ' £' || to_char(amount, 'FM999,999,990.00'), ', ' order by due, title) end
      into n, ks, t, b
      from (select m.id, m.title, m.amount, m.due, o.name as org from money m join organisations o on o.id = m.org_id
            where m.org_id = any (ids) and m.kind = 'owed' and not m.done and m.due between today - 14 and today
              and not notify_sent(p.user_id, 'owed:' || m.id || ':' || m.due)) x;
    if n > 0 then perform notify_add(p.user_id, ks, case when n = 1 then t else n || ' payments to check for' end, b, '/', 43200); end if;
  end if;

  -- Launches planned for today.
  if p.launches then
    select count(*), array_agg('launch:' || id || ':' || go_live), min(title || ' goes live today'),
           case when count(*) = 1 then min(org) else string_agg(title, ', ' order by title) end
      into n, ks, t, b
      from (select l.id, l.title, l.go_live, o.name as org from launches l join organisations o on o.id = l.org_id
            where l.org_id = any (ids) and not l.live and l.go_live = today
              and not notify_sent(p.user_id, 'launch:' || l.id || ':' || l.go_live)) x;
    if n > 0 then perform notify_add(p.user_id, ks, case when n = 1 then t else n || ' launches today' end, b, '/more/apps/launch', 43200); end if;
  end if;
end $$;

-- Once a minute.
create or replace function public.push_tick() returns void
language plpgsql security definer set search_path = public as $$
declare p notify_prefs;
begin
  if not pg_try_advisory_xact_lock(hashtext('push_tick')) then return; end if;
  for p in select * from notify_prefs np where exists (select 1 from push_devices d where d.user_id = np.user_id) loop
    -- One person's problem never stops anyone else's notifications.
    begin perform notify_collect(p); exception when others then raise warning 'notify_collect: %', sqlerrm; end;
  end loop;
  delete from push_outbox where created_at < now() - interval '1 hour';
  delete from notifications where created_at < now() - interval '30 days';
  perform push_send();
end $$;

-- Only the app's own functions can be called from outside.
revoke execute on function public.push_key(text, text), public.push_register(text, text, text, text, text), public.push_test(),
  public.push_claim(text), public.push_report(text, jsonb), public.push_send(), public.push_tick(),
  public.notify_add(uuid, text[], text, text, text, int), public.notify_collect(public.notify_prefs), public.notify_sent(uuid, text)
  from public, anon, authenticated;
grant execute on function public.push_key(text, text), public.push_register(text, text, text, text, text), public.push_test() to authenticated;
grant execute on function public.push_claim(text), public.push_report(text, jsonb) to anon, authenticated;

select cron.schedule('push-tick', '* * * * *', 'select public.push_tick()');

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
