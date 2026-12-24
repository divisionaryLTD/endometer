-- Status: the components of each organisation, their Now / Next / Later tasks and their activity. Shown on the Dashboard.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

create table if not exists public.components (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  status text not null default 'active' check (status in ('planned', 'active', 'hold', 'done')),
  progress smallint not null default 0 check (progress between 0 and 100),
  details text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id)
);
create index if not exists components_org_idx on public.components (org_id);

-- Tasks and activity always belong to the same organisation as their component, and go if it's deleted.
create table if not exists public.component_tasks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  component_id uuid not null,
  title text not null check (length(trim(title)) > 0),
  lane text not null default 'now' check (lane in ('now', 'next', 'later')),
  done boolean not null default false,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade on update cascade
);
create index if not exists component_tasks_org_idx on public.component_tasks (org_id, created_at desc);
create index if not exists component_tasks_component_idx on public.component_tasks (component_id);

create table if not exists public.component_activity (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  component_id uuid not null,
  title text not null check (length(trim(title)) > 0),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade on update cascade
);
create index if not exists component_activity_org_idx on public.component_activity (org_id, created_at desc);
create index if not exists component_activity_component_idx on public.component_activity (component_id);

-- Same rule as every other table: only members of the organisation can see or change them.
alter table public.components enable row level security;
alter table public.component_tasks enable row level security;
alter table public.component_activity enable row level security;
drop policy if exists "components: members all" on public.components;
create policy "components: members all" on public.components for all to authenticated
  using (public.is_member(org_id)) with check (public.is_member(org_id));
drop policy if exists "component_tasks: members all" on public.component_tasks;
create policy "component_tasks: members all" on public.component_tasks for all to authenticated
  using (public.is_member(org_id)) with check (public.is_member(org_id));
drop policy if exists "component_activity: members all" on public.component_activity;
create policy "component_activity: members all" on public.component_activity for all to authenticated
  using (public.is_member(org_id)) with check (public.is_member(org_id));
grant select, insert, update, delete on public.components, public.component_tasks, public.component_activity to authenticated;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
