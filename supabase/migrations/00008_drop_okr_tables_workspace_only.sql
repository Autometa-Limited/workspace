-- Make the autometa-workspace DB workspace-only: drop the vestigial OKR/delivery
-- tables left over from when the workspace was cloned off the OKR schema. The
-- standalone workspace never reads them (verified: zero .from() references in
-- notion-clone runtime code), and the OKR app uses a different project.
--
-- KEEP (shared — the workspace depends on these): organizations, people, teams
-- (workspace_teamspaces.team_id FK), person_teams.
--
-- Data backed up to supabase/backups/okr-tables-backup-2026-06-21.json before
-- the drop (only ~17 rows of test data existed). Applied via Supabase MCP
-- apply_migration on 2026-06-21.

DROP TABLE IF EXISTS
  standup_kpi_measurements, standup_tasks, standup_blockers, standups,
  task_custom_field_values, task_sprint_history, task_workspace_refs,
  task_roles, task_references, task_links, blockers, tasks,
  sprint_retros, sprints, kpi_measurements, kpis,
  team_key_results, team_okrs, company_key_results, company_okrs,
  periods, pipeline_stages, pipelines, custom_field_definitions,
  dashboards, workflow_rules, linked_teams
CASCADE;
