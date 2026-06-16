# Workspace Scalability Analysis — 2026-06-16

> **Note:** This is an analysis snapshot, not a guarantee. All numbers and findings reflect the 2026-06-16 staging state and may change as data grows, infrastructure moves, and code evolves.

## Context

Question raised — if there are ~1000 users and 100,000+ content items, will the workspace stay efficient, and can we measure/judge it? This documents the findings from inspecting the live staging DB (Supabase project ref `xujqivodvrjvdcodhshg`, region ap-south-1 / Mumbai) and the codebase.

## Current reality (baseline)

- Live data is tiny: 280 `workspace_pages`, 685 `workspace_blocks`, 4 `database_rows`, 4 `block_comments`, 0 `block_references`. So the system has NOT yet been exercised at scale.
- Measured production latency (https://autometa-workspace.vercel.app/workspace): TTFB ~1.65s warm, ~3.9s cold; DNS+connect+TLS ~0.3s; download ~0.04s; static JS from CDN edge ~0.35s. The entire cost is server-side render (DB roundtrips), not transfer.
- Root cause of current slowness (proven via `X-Vercel-Id: bom1::iad1::...`): Vercel function executes in `iad1` (US East) while Supabase DB is in Mumbai (ap-south-1) → every query crosses US↔Mumbai (~200ms × N queries). Fix in progress: pin Vercel to Tokyo (hnd1) + move Supabase to Tokyo (ap-northeast-1) for co-location. End-users are in East Asia.

## What is GOOD for scale

- Schema is well-indexed (indexes live in the DB, added via SQL editor — not in the migrations/ folder). Notable composite indexes:
  - **workspace_pages:** `idx_wp_org_archived_parent_type (org_id, is_archived, parent_id, page_type)`, `idx_wp_parent_type_archived (parent_id, page_type, is_archived, position) WHERE is_archived=false`, `idx_wp_id_org (id, org_id)`, GiST on `path` (ltree ancestor walks), created_at, archived, locked.
  - **database_rows:** `idx_database_rows_db_position (database_id, position) WHERE NOT is_archived`, GIN on `properties` (property filter/sort), org.
  - **workspace_blocks:** `idx_blocks_page_lane_position`, `idx_blocks_page_position`, GIN FTS on content (search).
  - **block_comments / block_references:** well indexed (block, page, thread, source/target).
- Sidebar/home fetch only TOP-LEVEL pages (`parent_id IS NULL` + page/database types + not archived) — bounded, index-backed. Children load lazily per-expand (`getWorkspaceChildren`). Home slices to 12.

## Scale RISKS (ranked)

1. **CRITICAL — `getDatabaseRows` (src/lib/actions/workspace.ts:1580)** fetches ALL rows of a database in one query (`.eq("database_id",…).eq("is_archived",false).order("position")` — no `.range()`/`.limit()`), then ships them all to the client. A database with 100k rows would load all 100k at once. Notion paginates/virtualizes (~50–100 rows/page). This is the #1 thing that breaks at "100k content". Fix: server-side pagination + client virtualization for database views.
2. **Region (cross-region DB roundtrips)** — already diagnosed; fixed by Tokyo co-location.
3. **RLS lints from Supabase performance advisors:** `auth_rls_initplan` (10 warnings — auth.uid() re-evaluated per row; should be `(select auth.uid())`) and `multiple_permissive_policies` (48). These slow large result sets. IMPORTANT NUANCE: workspace server actions use `createAdminClient()` (service role) which BYPASSES RLS, so these only bite queries issued directly from the client. Worth fixing for hygiene + any client-side reads. (Also 159 `unused_index` INFO — harmless, just unused because data is tiny; 39 `unindexed_foreign_keys` WARN — add indexes on FKs used in joins/cascades.)
4. **Concurrency (1000 simultaneous users)** — depends on Supabase connection pooler (use transaction mode / pgBouncer) + instance size + Vercel function concurrency. Small plans cap connections.
5. **Realtime (Liveblocks + Yjs)** — concurrent-editor scaling and cost is a separate axis (Liveblocks limits/pricing per concurrent connection).

## Can we JUDGE it? Yes — concrete plan

1. Seed a realistic dataset in a staging DB: 1000 users, 100k pages, and a database with 100k rows.
2. `EXPLAIN ANALYZE` the hot queries (tree/top-level fetch, getWorkspaceChildren, getDatabaseRows, search) to confirm index usage (no seq scans) + real timings.
3. Load test (k6 or artillery): 1000 virtual concurrent users against the endpoints; measure p50/p95/p99 latency + error rate.
4. Watch `pg_stat_statements` + re-run Supabase advisors under load to surface the slowest queries.

## Recommended order

1. Finish region fix (Tokyo) — addresses the current, real slowness.
2. Paginate/virtualize `getDatabaseRows` — the real "100k content" fix (separate PR).
3. Then run seed + load test to get actual numbers; fix RLS init-plan lints and unindexed FKs as hygiene.
