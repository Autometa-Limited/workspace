-- Per-member teamspace role (Notion-style: owner vs member).
--
-- workspace_teamspace_members previously only recorded WHO is in a teamspace.
-- The teamspace settings UI lets you mark members as "owner" (can manage the
-- teamspace + its members) vs "member". Defaults to 'member'; the teamspace
-- creator is set to 'owner' on create.
alter table public.workspace_teamspace_members
  add column if not exists role text not null default 'member'
  check (role in ('owner', 'member'));
