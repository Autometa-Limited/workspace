-- Atomic workspace (org) deletion.
--
-- Deleting an organizations row cascades MOST org-scoped tables, but a few do
-- NOT cascade and would be orphaned:
--   • database_properties / database_views / database_row_values — their legacy
--     FK to workspace_pages/databases was dropped, so they must be deleted by
--     the org's page/database/row ids first.
--   • a handful of OKR tables hang off organizations with NO ACTION.
-- This function removes them in FK-safe order, then the org row (which cascades
-- pages, databases, rows, blocks, comments, people, teamspaces, templates, …).
--
-- It does NOT touch auth.users — deleting a workspace must not delete the
-- person's account (they may own / belong to other workspaces). Authorization
-- (org_owner) is enforced by the calling server action before this runs.

create or replace function public.delete_workspace_org(p_org_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Non-cascading workspace children (legacy FK dropped).
  delete from database_row_values
    where row_id in (select id from database_rows where org_id = p_org_id);
  delete from database_properties
    where workspace_database_id in (select id from workspace_databases where org_id = p_org_id)
       or database_id in (select id from workspace_pages where org_id = p_org_id);
  delete from database_views
    where workspace_database_id in (select id from workspace_databases where org_id = p_org_id)
       or database_id in (select id from workspace_pages where org_id = p_org_id);

  -- org_id tables that don't cascade from organizations (defensive; mostly
  -- empty for a workspace-only org).
  delete from mcp_call_log where org_id = p_org_id;
  delete from workspace_favorites where org_id = p_org_id;
  delete from workspace_migration_metrics where org_id = p_org_id;
  delete from person_teams where org_id = p_org_id;
  delete from standup_tasks where org_id = p_org_id;
  delete from standup_blockers where org_id = p_org_id;
  delete from kpi_measurements where org_id = p_org_id;
  delete from company_key_results where org_id = p_org_id;
  delete from team_key_results where org_id = p_org_id;
  delete from custom_field_definitions where org_id = p_org_id;
  delete from task_roles where org_id = p_org_id;
  delete from pipeline_stages where org_id = p_org_id;
  delete from pipelines where org_id = p_org_id;

  -- Root delete cascades everything else org-scoped.
  delete from organizations where id = p_org_id;
end;
$$;
