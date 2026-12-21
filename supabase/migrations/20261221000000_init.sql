-- Endometer schema: organisations, inbox, items, links.
-- Run once on a new Supabase project: SQL Editor → New query → paste → Run.
-- Safe to run again (it skips what already exists).

create extension if not exists "pgcrypto";

-- ================================================================ organisations
-- An organisation is one business or area of life, e.g. Easy Repair, Zensite or Personal.
create table if not exists public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  color text not null default '#3a3a40',
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.org_members (
  org_id uuid not null references public.organisations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index if not exists org_members_user_idx on public.org_members (user_id);

-- Is the signed-in user a member of this organisation?
create or replace function public.is_member(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.org_members m where m.org_id = o and m.user_id = auth.uid())
$$;

create or replace function public.is_org_admin(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.org_members m where m.org_id = o and m.user_id = auth.uid() and m.role in ('owner', 'admin'))
$$;

-- Creates an organisation with the caller as its owner.
create or replace function public.create_organisation(org_name text, org_color text default '#3a3a40') returns public.organisations
language plpgsql security definer set search_path = public as $$
declare o public.organisations;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into public.organisations (name, color, created_by) values (trim(org_name), coalesce(org_color, '#3a3a40'), auth.uid()) returning * into o;
  insert into public.org_members (org_id, user_id, role) values (o.id, auth.uid(), 'owner');
  return o;
end $$;

-- ================================================================ inbox
-- The major things that need doing, shown on the Dashboard.
create table if not exists public.inbox (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  note text,                                    -- why it matters, e.g. "new lead"
  due text,                                     -- free text: Today, Fri, Next week
  bucket text not null default 'attention' check (bucket in ('attention', 'waiting', 'money')),
  done boolean not null default false,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists inbox_org_idx on public.inbox (org_id);

-- ================================================================ items
-- Todos, projects and processes, tracked from backlog to done.
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  type text not null default 'todo' check (type in ('todo', 'project', 'process')),
  status text not null default 'backlog' check (status in ('backlog', 'progress', 'hold', 'done')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists items_org_idx on public.items (org_id);

-- ================================================================ links (Artifacts)
-- Saved links: experiments, hosted pages and artifacts.
create table if not exists public.links (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  url text,
  status text not null default 'experiment' check (status in ('keep', 'experiment')),
  pinned boolean not null default false,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists links_org_idx on public.links (org_id);

-- ================================================================ row level security
-- You can only see and change data in organisations you're a member of.
alter table public.organisations enable row level security;
alter table public.org_members enable row level security;
alter table public.inbox enable row level security;
alter table public.items enable row level security;
alter table public.links enable row level security;

drop policy if exists "orgs: members read" on public.organisations;
create policy "orgs: members read" on public.organisations for select using (public.is_member(id));
drop policy if exists "orgs: admins update" on public.organisations;
create policy "orgs: admins update" on public.organisations for update using (public.is_org_admin(id)) with check (public.is_org_admin(id));
drop policy if exists "orgs: owners delete" on public.organisations;
create policy "orgs: owners delete" on public.organisations for delete using (
  exists (select 1 from public.org_members m where m.org_id = id and m.user_id = auth.uid() and m.role = 'owner'));

drop policy if exists "members: read own orgs" on public.org_members;
create policy "members: read own orgs" on public.org_members for select using (user_id = auth.uid() or public.is_member(org_id));

do $$
declare t text;
begin
  foreach t in array array['inbox', 'items', 'links'] loop
    execute format('drop policy if exists "%1$s: members all" on public.%1$I', t);
    execute format('create policy "%1$s: members all" on public.%1$I for all using (public.is_member(org_id)) with check (public.is_member(org_id))', t);
  end loop;
end $$;

grant execute on function public.create_organisation(text, text) to authenticated;
