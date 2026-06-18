-- Time-limited member access.
--
-- Two levels:
--   • teamspace: workspace_teamspace_members.expires_at — when set and past,
--     the member no longer sees that teamspace (filtered in getTeamspaces).
--   • workspace: people.access_expires_at — when set and past, a lazy sweep on
--     workspace load deactivates the person (is_active=false), revoking access.
-- NULL = no expiry (permanent), the default.
alter table public.workspace_teamspace_members
  add column if not exists expires_at timestamptz;

alter table public.people
  add column if not exists access_expires_at timestamptz;

-- Partial index to make the workspace sweep (expired, still-active people) cheap.
create index if not exists people_access_expiry_idx
  on public.people (org_id, access_expires_at)
  where access_expires_at is not null and is_active = true;
