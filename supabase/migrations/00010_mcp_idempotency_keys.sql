-- Idempotency for create_database_row (MCP).
--
-- A socket close after the row commits but before the response returns makes
-- an MCP agent retry the same create_database_row call, producing a duplicate
-- row. The retry-after-disconnect symptom is documented in the workspace
-- testing plan. A pure-code "SELECT then INSERT" check can't stop this — two
-- concurrent retries both see "no existing row" and both insert. Only a
-- DB-level UNIQUE constraint is atomic, so the second insert is rejected and
-- the call resolves to the already-created row.
--
-- The caller passes an optional client_token; the MCP handler claims it here
-- (PK = (database_id, client_token)) and binds row_id once the row is created.
-- The create handler degrades gracefully if this table is absent, so applying
-- the migration is safe to do independently of the code deploy.
--
-- Server-only: written exclusively by the MCP route via the service-role
-- client (which bypasses RLS), so enable RLS with no policies to deny
-- anon/authenticated — consistent with 00009.

CREATE TABLE IF NOT EXISTS public.mcp_idempotency_keys (
  database_id  uuid        NOT NULL,
  client_token text        NOT NULL,
  row_id       uuid,
  org_id       uuid        NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (database_id, client_token)
);

ALTER TABLE public.mcp_idempotency_keys ENABLE ROW LEVEL SECURITY;
