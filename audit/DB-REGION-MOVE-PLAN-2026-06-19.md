# DB region move — co-locate Supabase with Vercel (Tokyo)

> The real fix for the create/load slowness. See
> `audit/COLD-START-2026-06-19.md` for the diagnosis.

## Problem (proven)

| Component | Region | |
|---|---|---|
| Vercel functions | `hnd1` (Tokyo) | `vercel.json` |
| Supabase `xujqivodvrjvdcodhshg` | `ap-south-1` (Mumbai) | Supabase project list |

Every **uncached** query (page create, `getWorkspacePage`, `getPageAncestors`,
all mutations) crosses Tokyo ↔ Mumbai (~6,000 km, ~80–120 ms RTT), stacked over
multiple round-trips. Cached reads (home) dodge it, which is why the home scores
97 but create/load feel slow.

## Goal

Both tiers in the same region, closest to the East-Asia end users → **keep
Vercel `hnd1`, move the DB to `ap-northeast-1` (Tokyo).** Per-query latency drops
from ~100 ms to single-digit ms. (The org already runs several `ap-northeast-1`
projects, so the region is available.)

Supabase **cannot change a project's region in place** — the move = stand up a
new project in `ap-northeast-1`, migrate everything, repoint, cut over.

## What must migrate (don't miss any)

1. **Schema** — tables, enums, views, functions, triggers, RLS policies,
   extensions.
2. **⚠️ Manually-added indexes** — the perf indexes were added via the SQL editor
   and are **NOT** in `supabase/migrations/`. A full `pg_dump` captures them (they
   live in the DB); applying only the migrations folder would silently drop them
   and re-introduce seq scans. Verify index list matches post-restore.
3. **Data** — all `workspace_*`, `database_rows`, `block_*`, `people`, org tables,
   etc.
4. **`auth` schema** (auth.users + identities) — or users can't log in.
5. **Storage** — buckets + objects (page covers, home illustrations, uploads).
6. **Secrets/config** — JWT secret differs on the new project, so **all existing
   sessions invalidate → every user re-logs in once.** Plan the cutover when that's
   acceptable.

## Migration steps

1. **Prep** — pick a low-traffic maintenance window; freeze writes (or accept a
   short read-only window). Keep the old project untouched as the rollback.
2. **Create** the new project in `ap-northeast-1`.
3. **Schema + data** — cleanest path is a full dump/restore so manual indexes,
   policies, and functions come along:
   ```bash
   # from old (Mumbai)
   supabase db dump --db-url "<OLD_POOLER_OR_DIRECT_URL>" -f full.sql        # schema
   supabase db dump --db-url "<OLD_...>" --data-only -f data.sql            # data
   # into new (Tokyo)
   psql "<NEW_DIRECT_URL>" -f full.sql
   psql "<NEW_DIRECT_URL>" -f data.sql
   ```
   (Or use Supabase's backup → restore-into-new-project flow / support-assisted
   migration if preferred.)
4. **Auth** — include the `auth` schema in the dump, or use Supabase's auth
   migration. Confirm `auth.users` row count matches.
5. **Storage** — migrate buckets + objects (Supabase storage migration / `rclone`
   on the S3-compatible endpoints). Confirm object counts.
6. **Verify on the new project** (before any cutover):
   - row counts per table match old;
   - index list matches (`select indexname from pg_indexes where schemaname='public'`);
   - `EXPLAIN ANALYZE` the hot queries → no seq scans;
   - RLS policies + functions present;
   - region is `ap-northeast-1` (`list_projects`).
7. **Repoint env** (Vercel project + local `.env.local`):
   - `NEXT_PUBLIC_SUPABASE_URL` → new project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable) → new
   - `SUPABASE_SERVICE_ROLE_KEY` → new
   - any hardcoded project ref (CLAUDE.md MCP block, scripts, MCP config).
8. **Final delta sync** (if writes weren't frozen) then **redeploy from `main`**.
9. **Smoke test** on prod: log in (expect re-login), open a page, create a page,
   create a DB row, edit + save, search. Confirm create/load feel instant.
10. **Measure** — re-run the create/load timing + Lighthouse; compare to the
    2026-06-19 baseline.
11. **Decommission** the Mumbai project only after a few days of clean prod.

## Risks / call-outs

- **Re-login for all users** (new JWT secret) — communicate it.
- **Downtime / read-only window** during the final sync + cutover.
- **Storage + auth** are the easy-to-forget pieces — don't dump only `public`.
- **Manual indexes** (see #2) — the single biggest "it still feels slow after the
  move" trap.
- **Realtime / Liveblocks** — Liveblocks is a separate service (unaffected), but
  Supabase Realtime channels move with the project; re-verify live updates.
- The current prod DB is named `v2okr-staging` — consider naming the new one
  clearly (e.g. `autometa-workspace-prod`) while we're at it.

## Decision needed from you

This touches prod data + a maintenance window + a forced re-login, so it's your
call to schedule. When you approve, I can: produce the exact dump/restore command
set against the real connection strings, do a dry-run into a throwaway Tokyo
project to time it, and prep the env-var diff for Vercel.
