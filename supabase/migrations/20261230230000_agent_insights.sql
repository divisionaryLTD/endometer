-- Insights: when an agent notices something worth knowing that doesn't need you, its card is black with the insight as the headline.
-- Run in the ENDOMETER project, after the amber cards SQL: SQL Editor → New query → paste → Run. Safe to run again.
-- It replaces agent_card() from the amber cards SQL, so if you ever run that one again, run this one after it.
--
-- An insight is an entry in the run's log marked { "insight": true }, put there by api/agent.js.

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'notifications_kind_check' and pg_get_constraintdef(oid) like '%warn%') then
    raise exception 'Run supabase/migrations/20261230220000_cards_amber.sql first, then this one again.';
  end if;
end $$;

alter table public.notify_prefs add column if not exists insights boolean not null default false; -- for your devices. The corner is in notify_corner(), and on until you say otherwise

create or replace function public.agent_card() returns trigger language plpgsql security definer set search_path = '' as $$
declare ref text := 'agent:' || new.id; url text := '/more/agents?view=activity&run=' || new.id; away boolean := public.notify_away(); insight text;
begin
  if new.status = 'running' then
    perform public.notify_tell(new.user_id, 'starts', 'busy', ref, '{}', new.agent_name || ' is running', 'In ' || (new.mode ->> 'title'), url, 'View run', new.org_id, 3600, away);
  elsif new.status = 'done' and old.status = 'running' then
    select x ->> 'note' into insight from jsonb_array_elements(new.log) x where x ->> 'insight' = 'true' limit 1;
    -- Switched off, it's an ordinary finish.
    if insight is not null and exists (select 1 from public.notify_prefs p where p.user_id = new.user_id and not (public.notify_corner(p, 'insights') or (away and p.insights))) then insight := null; end if;
    if insight is not null then
      perform public.notify_tell(new.user_id, 'insights', 'plain', ref, '{}', insight, new.agent_name || ': ' || new.summary, url, 'View run', new.org_id, 43200, away);
    else
      perform public.notify_tell(new.user_id, 'finishes', 'good', ref, '{}', new.agent_name || ' has finished', new.summary, url, 'View run', new.org_id, 43200, away);
    end if;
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

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
