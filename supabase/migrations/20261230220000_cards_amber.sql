-- Amber cards: something needs you to decide. Red is now only for things that are broken, and green for things that are finished.
-- Run in the ENDOMETER project, after the cards SQL: SQL Editor → New query → paste → Run. Safe to run again.
-- It replaces agent_card() from the cards SQL, so if you ever run that one again, run this one after it.

do $$ begin
  if to_regprocedure('public.agent_card()') is null then raise exception 'Run supabase/migrations/20261230210000_cards.sql first, then this one again.'; end if;
end $$;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in ('busy', 'good', 'warn', 'bad', 'plain'));

-- As in the cards SQL, but an agent that's waiting for you, or that stopped at its limit, is amber. Both come under "An agent needs you".
create or replace function public.agent_card() returns trigger language plpgsql security definer set search_path = '' as $$
declare ref text := 'agent:' || new.id; url text := '/more/agents?view=activity&run=' || new.id; away boolean := public.notify_away();
begin
  if new.status = 'running' then
    perform public.notify_tell(new.user_id, 'starts', 'busy', ref, '{}', new.agent_name || ' is running', 'In ' || (new.mode ->> 'title'), url, 'View run', new.org_id, 3600, away);
  elsif new.status = 'done' and old.status = 'running' then
    perform public.notify_tell(new.user_id, 'finishes', 'good', ref, '{}', new.agent_name || ' has finished', new.summary, url, 'View run', new.org_id, 43200, away);
  elsif new.status in ('waiting', 'limit') then
    perform public.notify_tell(new.user_id, 'agents', 'warn', ref, '{}', new.agent_name || case new.status when 'limit' then ' stopped at its limit' else ' needs you' end, new.summary, url, 'Review', new.org_id, 43200, away);
  elsif new.status = 'failed' then
    perform public.notify_tell(new.user_id, 'breaks', 'bad', ref, '{}', new.agent_name || ' couldn''t finish', new.summary, url, 'See why', new.org_id, 43200, away);
  elsif new.status in ('done', 'closed') then perform public.notify_drop(ref); -- you've dealt with it
  end if;
  return null;
exception when others then raise warning 'agent_card: %', sqlerrm; return null;
end $$;
revoke all on function public.agent_card() from public, anon, authenticated;

-- The ones already there.
update public.notifications set kind = 'warn', go = 'Review' where ref like 'agent:%' and kind in ('good', 'bad') and (title like '% needs you' or title like '% stopped at its limit');
