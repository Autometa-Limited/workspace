-- Pending teamspace invites.
--
-- When a teamspace member invites an email that isn't yet an org member, we
-- DON'T create a people row (per the self-onboard model — the row is created
-- when the person actually signs in). Instead we record a pending invite here.
-- On first sign-in, ensureSelfServeWorkspace() consumes matching pending
-- invites: it makes the person a member of the inviter's org + adds them to the
-- teamspace, and marks the invite accepted — instead of spinning up a fresh
-- personal org. The Manage Members dialog reads pending rows to show
-- "invited · pending" vs accepted members.

create table if not exists public.workspace_teamspace_invites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  teamspace_id uuid not null references public.workspace_teamspaces (id) on delete cascade,
  email text not null,
  invited_by uuid references public.people (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);

-- At most one active pending invite per (teamspace, email).
create unique index if not exists workspace_teamspace_invites_unique_pending
  on public.workspace_teamspace_invites (teamspace_id, lower(email))
  where status = 'pending';

-- Fast lookup of all pending invites for an email at sign-in time.
create index if not exists workspace_teamspace_invites_email_pending
  on public.workspace_teamspace_invites (lower(email))
  where status = 'pending';

-- All access is via the service-role admin client in server actions, so lock
-- the table down with RLS enabled and no policies (service role bypasses RLS).
alter table public.workspace_teamspace_invites enable row level security;
