-- Workspace (org-level) invites.
--
-- Until now the only invite was teamspace-scoped (teamspace_id NOT NULL). We
-- now also support inviting someone to the WHOLE workspace (org) without
-- pinning them to a specific teamspace. Rather than a parallel table, we reuse
-- workspace_teamspace_invites with a NULLABLE teamspace_id:
--   • teamspace_id IS NOT NULL  → teamspace invite (join org + that teamspace)
--   • teamspace_id IS NULL      → workspace invite (join org as a member only)
--
-- consumePendingTeamspaceInvites() already creates the org `people` row for any
-- pending invite; for a NULL teamspace it simply skips the teamspace-member
-- step. One consume path, one /invite route, one email sender — two invite kinds.

alter table public.workspace_teamspace_invites
  alter column teamspace_id drop not null;

-- At most one active pending WORKSPACE invite per (org, email). The existing
-- per-(teamspace, email) unique index already covers teamspace invites; this
-- partial index covers the NULL-teamspace (org-level) rows, which the other
-- index ignores (its predicate is unaffected, but NULLs never collide there).
create unique index if not exists workspace_org_invites_unique_pending
  on public.workspace_teamspace_invites (org_id, lower(email))
  where status = 'pending' and teamspace_id is null;
