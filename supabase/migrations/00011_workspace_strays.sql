-- Stray instrumentation.
--
-- "Strays" = orphaned / malformed workspace entities: a top-level page with no
-- parent AND no teamspace (can't resolve a governing teamspace → 404), a row
-- whose parent database is gone, a malformed block, etc. Such data used to sit
-- silently broken in workspace_pages. This table records a non-destructive
-- REFERENCE + reason whenever a stray is detected (from MCP or UI), so the UI
-- can nudge the user ("check your strays") instead of leaving dead data around.
-- The offending row is NOT moved or deleted — this is a tracking layer.
--
-- Server-only: written/read exclusively via the service-role client (which
-- bypasses RLS) inside server actions / MCP tools, which scope by org_id in
-- code. Enable RLS with no policies to deny anon/authenticated — consistent
-- with 00009 / 00010.

CREATE TABLE IF NOT EXISTS public.workspace_strays (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      uuid        NOT NULL,
  page_id     uuid,
  entity_type text        NOT NULL DEFAULT 'page',
  reason      text        NOT NULL,
  detail      jsonb       NOT NULL DEFAULT '{}'::jsonb,
  source      text        NOT NULL DEFAULT 'scan',
  resolved    boolean     NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

-- Dedup: one record per (org, page, reason). Re-detecting the same orphan
-- upserts instead of piling duplicate rows. (page_id NULLs are distinct, so
-- page-less strays are not deduped — acceptable, they're rare.)
CREATE UNIQUE INDEX IF NOT EXISTS workspace_strays_dedup
  ON public.workspace_strays (org_id, page_id, reason);

-- Fast unresolved-count for the UI alert.
CREATE INDEX IF NOT EXISTS workspace_strays_org_unresolved
  ON public.workspace_strays (org_id) WHERE resolved = false;

ALTER TABLE public.workspace_strays ENABLE ROW LEVEL SECURITY;
