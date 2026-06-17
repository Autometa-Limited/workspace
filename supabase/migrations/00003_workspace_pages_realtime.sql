-- Live sidebar: add workspace_pages to the supabase_realtime publication so
-- the browser can subscribe to postgres_changes and refresh the sidebar tree
-- when any process (an MCP agent in the background, another device) inserts /
-- updates / deletes a page in the org — without a manual reload.
--
-- Idempotent: only adds the table if it isn't already in the publication.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'workspace_pages'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.workspace_pages';
  END IF;
END $$;
