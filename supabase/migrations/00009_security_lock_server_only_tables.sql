-- SECURITY_GUARD: lock server-only tables that had RLS disabled (anon key could
-- read/write them). These are accessed ONLY via the service-role client, which
-- bypasses RLS — so enabling RLS with no policies denies anon/authenticated
-- while the app keeps working. Verified none are touched by any client/anon
-- component or realtime channel. Applied via Supabase MCP on 2026-06-21.
--
-- NOT enabled here (need real policies first — anon client + realtime read them):
--   workspace_pages, workspace_teamspaces, database_properties, database_views,
--   database_row_values, agent_conversations, agent_messages.

ALTER TABLE public.mcp_call_log ENABLE ROW LEVEL SECURITY;            -- api_key_id / ip / user-agent
ALTER TABLE public.workspace_feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_migration_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.migration_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_favorites ENABLE ROW LEVEL SECURITY;

-- Cleanup: drop empty, unused backup tables (only referenced in generated types).
DROP TABLE IF EXISTS public.backup_2026_05_04_database_row_values CASCADE;
DROP TABLE IF EXISTS public.backup_2026_05_04_database_properties_legacy_fk CASCADE;
DROP TABLE IF EXISTS public.backup_2026_05_04_database_views_legacy_fk CASCADE;
