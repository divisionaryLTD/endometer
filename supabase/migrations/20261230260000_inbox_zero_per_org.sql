-- Inbox zero for each organisation, as well as for all of them at once: it follows the inbox you're looking at.
-- Run in the ENDOMETER project, after the inbox zero SQL: SQL Editor → New query → paste → Run. Safe to run again.

do $$ begin
  if to_regclass('public.inbox_zeros') is null then raise exception 'Run supabase/migrations/20261230250000_inbox_zero.sql first, then this one again.'; end if;
end $$;

-- A row is either one organisation's inbox (org_id), or all of someone's at once, for All organisations (user_id).
alter table public.inbox_zeros add column if not exists org_id uuid references public.organisations (id) on delete cascade;
alter table public.inbox_zeros alter column user_id drop not null;
alter table public.inbox_zeros drop constraint if exists inbox_zeros_whose_check;
alter table public.inbox_zeros add constraint inbox_zeros_whose_check check (num_nonnulls(org_id, user_id) = 1);
create index if not exists inbox_zeros_org_idx on public.inbox_zeros (org_id, at desc);
create unique index if not exists inbox_zeros_org_open_idx on public.inbox_zeros (org_id) where until is null;

-- You can read your own and your organisations'. Only the triggers below write them.
drop policy if exists "own inbox zeros" on public.inbox_zeros;
create policy "own inbox zeros" on public.inbox_zeros for select to authenticated using (user_id = auth.uid() or public.is_member(org_id));

-- Notes that an inbox was cleared, or that something landed in it. Give it an organisation or a person, not both.
create or replace function public.inbox_zero_note(p_org uuid, p_user uuid, p_left boolean, p_back boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('inbox_zero:' || coalesce(p_org, p_user)::text, 0)); -- two ticks at once still count as clearing it
  -- The inbox is what the Dashboard shows as Inbox: not done, not in a queue, Waiting or Money, and not with an agent
  -- that's busy on it. All organisations leaves out hidden ones.
  if exists (
    select 1 from public.inbox i
    where (i.org_id = p_org or i.org_id in (select m.org_id from public.org_members m join public.organisations o on o.id = m.org_id and not o.hidden where m.user_id = p_user))
      and not i.done and i.queue_id is null and i.bucket = 'attention'
      and coalesce((select r.status from public.agent_runs r where r.inbox_id = i.id order by r.created_at desc limit 1), '') not in ('queued', 'running')
  ) then
    -- Put straight back, as with Undo: it was never really cleared.
    if p_back then delete from public.inbox_zeros z where (z.org_id = p_org or z.user_id = p_user) and z.until is null and z.at > now() - interval '1 minute'; end if;
    update public.inbox_zeros z set until = now() where (z.org_id = p_org or z.user_id = p_user) and z.until is null;
  elsif p_left then
    insert into public.inbox_zeros (org_id, user_id) values (p_org, p_user) on conflict do nothing;
  end if;
end $$;
revoke all on function public.inbox_zero_note(uuid, uuid, boolean, boolean) from public, anon, authenticated;

-- Looks at an organisation's inbox, then at All organisations for everyone in it.
create or replace function public.inbox_zero_check(p_org uuid, p_left boolean, p_back boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  perform public.inbox_zero_note(p_org, null, p_left, p_back);
  for u in select m.user_id from public.org_members m where m.org_id = p_org order by m.user_id loop
    perform public.inbox_zero_note(null, u, p_left, p_back);
  end loop;
exception when others then raise warning 'inbox_zero_check: %', sqlerrm; -- never gets in the way of the inbox itself
end $$;
revoke all on function public.inbox_zero_check(uuid, boolean, boolean) from public, anon, authenticated;

-- As before, but moving something to another organisation counts as leaving one inbox and landing in the other.
create or replace function public.inbox_zero_row() returns trigger language plpgsql security definer set search_path = '' as $$
declare was boolean := false; is_in boolean := false; moved boolean := false;
begin
  if tg_op <> 'INSERT' then was := not old.done and old.queue_id is null and old.bucket = 'attention'; end if;
  if tg_op <> 'DELETE' then is_in := not new.done and new.queue_id is null and new.bucket = 'attention'; end if;
  if tg_op = 'UPDATE' then moved := new.org_id <> old.org_id; end if;
  if was and (moved or not is_in) then perform public.inbox_zero_check(old.org_id, true, false); end if;
  if is_in and (moved or not was) then perform public.inbox_zero_check(new.org_id, false, tg_op = 'UPDATE'); end if;
  return null;
end $$;
revoke all on function public.inbox_zero_row() from public, anon, authenticated;
drop trigger if exists inbox_zero on public.inbox;
create trigger inbox_zero after insert or delete or update of done, queue_id, bucket, org_id on public.inbox for each row execute function public.inbox_zero_row();

-- An inbox that's already clear when you add the target counts straight away.
create or replace function public.inbox_zero_tracker() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform public.inbox_zero_check(new.org_id, true, false); return null; end $$;
revoke all on function public.inbox_zero_tracker() from public, anon, authenticated;
drop trigger if exists trackers_inbox_zero on public.trackers;
create trigger trackers_inbox_zero after insert on public.trackers for each row when (new.kind = 'inbox_zero') execute function public.inbox_zero_tracker();
do $$ declare o uuid; begin
  for o in select distinct org_id from public.trackers where kind = 'inbox_zero' and ended_on is null loop perform public.inbox_zero_check(o, true, false); end loop;
end $$;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
