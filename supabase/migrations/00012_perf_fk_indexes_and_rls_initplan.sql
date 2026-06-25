-- 00012_perf_fk_indexes_and_rls_initplan.sql
--
-- Performance pass #1 (region-independent, pure-SQL). Sourced from
-- pg_stat_statements + Supabase performance advisors on the prod workspace DB.
--
-- Two safe, high-value changes:
--   (A) Covering indexes for foreign keys that had none — speeds joins and,
--       critically, cascade-delete checks (a bulk page delete measured 3.2s).
--       `idx_workspace_pages_teamspace_id` also helps the teamspace ACL path.
--   (B) RLS "initplan" fix — wrap auth.uid() in a scalar subquery so Postgres
--       evaluates it ONCE per statement instead of once PER ROW. Semantically
--       identical; only the evaluation count changes. Matters as row counts grow.
--
-- Both are reversible. Indexes use IF NOT EXISTS so re-running is a no-op.
-- (For very large tables you can swap CREATE INDEX → CREATE INDEX CONCURRENTLY
--  and run those lines individually, outside a transaction.)

-- ─────────────────────────────────────────────────────────────────────────────
-- (A) Covering indexes for unindexed foreign keys (25)
-- ─────────────────────────────────────────────────────────────────────────────
create index if not exists idx_block_comments_resolved_by            on public.block_comments (resolved_by);
create index if not exists idx_block_permissions_granted_by          on public.block_permissions (granted_by);
create index if not exists idx_block_permissions_org_id              on public.block_permissions (org_id);
create index if not exists idx_block_reactions_org_id                on public.block_reactions (org_id);
create index if not exists idx_database_rows_created_by              on public.database_rows (created_by);
create index if not exists idx_google_calendar_events_org_id         on public.google_calendar_events (org_id);
create index if not exists idx_page_permissions_granted_by           on public.page_permissions (granted_by);
create index if not exists idx_page_permissions_org_id               on public.page_permissions (org_id);
create index if not exists idx_page_share_links_created_by           on public.page_share_links (created_by);
create index if not exists idx_page_versions_edited_by               on public.page_versions (edited_by);
create index if not exists idx_page_versions_org_id                  on public.page_versions (org_id);
create index if not exists idx_people_reports_to                     on public.people (reports_to);
create index if not exists idx_system_events_person_id               on public.system_events (person_id);
create index if not exists idx_teams_lead_id                         on public.teams (lead_id);
create index if not exists idx_workspace_blocks_created_by           on public.workspace_blocks (created_by);
create index if not exists idx_workspace_blocks_last_edited_by       on public.workspace_blocks (last_edited_by);
create index if not exists idx_workspace_databases_created_by        on public.workspace_databases (created_by);
create index if not exists idx_workspace_feature_flags_updated_by    on public.workspace_feature_flags (updated_by);
create index if not exists idx_workspace_page_favorites_org_id       on public.workspace_page_favorites (org_id);
create index if not exists idx_workspace_pages_archived_by           on public.workspace_pages (archived_by);
create index if not exists idx_workspace_pages_created_by            on public.workspace_pages (created_by);
create index if not exists idx_workspace_pages_teamspace_id          on public.workspace_pages (teamspace_id);
create index if not exists idx_workspace_teamspace_invites_invited_by on public.workspace_teamspace_invites (invited_by);
create index if not exists idx_workspace_teamspace_members_added_by  on public.workspace_teamspace_members (added_by);
create index if not exists idx_workspace_teamspaces_created_by       on public.workspace_teamspaces (created_by);

-- ─────────────────────────────────────────────────────────────────────────────
-- (B) RLS initplan: auth.uid() → (select auth.uid()) — evaluate once, not per row
-- ─────────────────────────────────────────────────────────────────────────────
alter policy "block_comments_member_access" on public.block_comments
  using (org_id in (
    select people.org_id from people
    where people.auth_user_id = (select auth.uid()) and people.is_active = true))
  with check (org_id in (
    select people.org_id from people
    where people.auth_user_id = (select auth.uid()) and people.is_active = true));

alter policy "Users can read own notifications" on public.notifications
  using (person_id in (
    select people.id from people where people.auth_user_id = (select auth.uid())));

alter policy "Users can update own notifications" on public.notifications
  using (person_id in (
    select people.id from people where people.auth_user_id = (select auth.uid())));

alter policy "page_share_links_delete" on public.page_share_links
  using (org_id in (
    select person.org_id from people person where person.auth_user_id = (select auth.uid())));

alter policy "page_share_links_insert" on public.page_share_links
  with check (org_id in (
    select person.org_id from people person where person.auth_user_id = (select auth.uid())));

alter policy "page_share_links_select" on public.page_share_links
  using (org_id in (
    select person.org_id from people person where person.auth_user_id = (select auth.uid())));

alter policy "users read own workspace prefs" on public.user_workspace_preferences
  using (user_id = (select auth.uid()));

alter policy "users write own workspace prefs" on public.user_workspace_preferences
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

alter policy "wsm_read_self" on public.workspace_teamspace_members
  using (person_id in (
    select people.id from people where people.auth_user_id = (select auth.uid())));
