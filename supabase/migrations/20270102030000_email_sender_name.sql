-- The name people see on emails from each organisation's chats. Empty means the organisation's own name.
-- Run in the ENDOMETER project, after the messages SQL: SQL Editor → New query → paste → Run. Safe to run again.
-- It replaces message_out() from the messages SQL, so if you ever run that one again, run this one after it.

alter table public.organisations add column if not exists sender text;
alter table public.organisations drop constraint if exists organisations_sender_check;
alter table public.organisations add constraint organisations_sender_check check (length(sender) between 1 and 80);

-- As before, but `org` is the name to send as.
create or replace function public.message_out(p_row uuid, p_channel text, p_subject text, p_body text, p_files jsonb default '[]') returns jsonb language plpgsql set search_path = '' as $$
declare c public.message_chats; l public.message_lines; dest text; said text := btrim(coalesce(p_body, '')); files jsonb := coalesce(p_files, '[]');
begin
  select * into c from public.message_chats x where x.inbox_id = p_row for update;
  if c.inbox_id is null then raise exception 'That chat no longer exists.'; end if;
  dest := case p_channel when 'text' then c.phone when 'email' then c.email end;
  if dest is null then raise exception '%', case p_channel when 'text' then 'Add their mobile number first.' else 'Add their email address first.' end; end if;
  if said = '' and jsonb_array_length(files) = 0 then raise exception 'Write a message first.'; end if;
  insert into public.message_lines (inbox_id, channel, address, subject, body, files)
    values (p_row, p_channel, dest, case when p_channel = 'email' then left(btrim(p_subject), 200) end, said, files) returning * into l;
  update public.message_chats x set channel = p_channel, failed = false, unread = false, updated_at = now(),
    last = 'You: ' || coalesce(nullif(left(said, 195), ''), files -> 0 ->> 'name') where x.inbox_id = p_row;
  return jsonb_build_object('id', l.id, 'to', dest, 'code', c.code, 'org', (select coalesce(o.sender, o.name) from public.organisations o where o.id = c.org_id),
    'thread', (select m.mail_ref from public.message_lines m where m.inbox_id = p_row and m.theirs and m.mail_ref is not null order by m.created_at desc limit 1));
end $$;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
