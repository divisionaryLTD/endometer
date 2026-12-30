-- Inbox zero: remembers each time your inbox is cleared, and when something next lands in it, for a target in Tracking.
-- Run in the ENDOMETER project, after the agents SQL: SQL Editor → New query → paste → Run. Safe to run again.

alter table public.trackers drop constraint if exists trackers_kind_check;
alter table public.trackers add constraint trackers_kind_check check (kind in ('check', 'count', 'inbox', 'inbox_zero', 'items', 'launches', 'money_in', 'changelog'));

-- Belongs to you, not to an organisation, as it's your whole inbox that has to be empty.
create table if not exists public.inbox_zeros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now(),   -- when the last thing left
  until timestamptz                        -- when something next landed. Empty = still clear
);
create index if not exists inbox_zeros_user_idx on public.inbox_zeros (user_id, at desc);
create unique index if not exists inbox_zeros_open_idx on public.inbox_zeros (user_id) where until is null;

-- You can read your own. Only the triggers below write them.
alter table public.inbox_zeros enable row level security;
drop policy if exists "own inbox zeros" on public.inbox_zeros;
create policy "own inbox zeros" on public.inbox_zeros for select to authenticated using (user_id = auth.uid());
revoke all on public.inbox_zeros from anon, authenticated;
grant select on public.inbox_zeros to authenticated;

-- Looks at the inbox of everyone in an organisation. The inbox is what the Dashboard shows as Inbox: not done, not in a
-- queue, Waiting or Money, not in a hidden organisation, and not with an agent that's busy on it.
create or replace function public.inbox_zero_check(p_org uuid, p_left boolean, p_back boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  for u in select m.user_id from public.org_members m where m.org_id = p_org order by m.user_id loop
    perform pg_advisory_xact_lock(hashtextextended('inbox_zero:' || u::text, 0)); -- two ticks at once still count as clearing it
    if exists (
      select 1 from public.inbox i
      join public.org_members m on m.org_id = i.org_id and m.user_id = u
      join public.organisations o on o.id = i.org_id and not o.hidden
      where not i.done and i.queue_id is null and i.bucket = 'attention'
        and coalesce((select r.status from public.agent_runs r where r.inbox_id = i.id order by r.created_at desc limit 1), '') not in ('queued', 'running')
    ) then
      -- Put straight back, as with Undo: it was never really cleared.
      if p_back then delete from public.inbox_zeros z where z.user_id = u and z.until is null and z.at > now() - interval '1 minute'; end if;
      update public.inbox_zeros z set until = now() where z.user_id = u and z.until is null;
    elsif p_left then
      insert into public.inbox_zeros (user_id) values (u) on conflict do nothing;
    end if;
  end loop;
exception when others then raise warning 'inbox_zero_check: %', sqlerrm; -- never gets in the way of the inbox itself
end $$;
revoke all on function public.inbox_zero_check(uuid, boolean, boolean) from public, anon, authenticated;

create or replace function public.inbox_zero_row() returns trigger language plpgsql security definer set search_path = '' as $$
declare was boolean := false; is_in boolean := false;
begin
  if tg_op <> 'INSERT' then was := not old.done and old.queue_id is null and old.bucket = 'attention'; end if;
  if tg_op <> 'DELETE' then is_in := not new.done and new.queue_id is null and new.bucket = 'attention'; end if;
  if was <> is_in then perform public.inbox_zero_check(case when tg_op = 'DELETE' then old.org_id else new.org_id end, was, is_in and tg_op = 'UPDATE'); end if;
  return null;
end $$;
revoke all on function public.inbox_zero_row() from public, anon, authenticated;
drop trigger if exists inbox_zero on public.inbox;
create trigger inbox_zero after insert or delete or update of done, queue_id, bucket on public.inbox for each row execute function public.inbox_zero_row();

-- An agent that stops to ask you something puts its row back in view.
create or replace function public.inbox_zero_run() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform public.inbox_zero_check(new.org_id, false, false); return null; end $$;
revoke all on function public.inbox_zero_run() from public, anon, authenticated;
drop trigger if exists agent_runs_inbox_zero on public.agent_runs;
create trigger agent_runs_inbox_zero after update of status on public.agent_runs for each row
  when (new.inbox_id is not null and new.status is distinct from old.status) execute function public.inbox_zero_run();

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
