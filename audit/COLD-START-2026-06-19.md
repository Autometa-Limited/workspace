# Workspace perf investigation — 2026-06-19

## Lighthouse baseline (warm)

Live desktop audit on `https://autometa-workspace.vercel.app/workspace`,
2026-06-19 — **performance 97/100**:

| Metric | Value |
|---|---|
| First Contentful Paint | 0.3 s |
| Largest Contentful Paint | 0.7 s |
| Total Blocking Time | 20 ms |
| Cumulative Layout Shift | 0 |
| Time to Interactive | 0.7 s |
| Server response (warm) | 100 ms |

Report: `audit/lighthouse/2026-06-19/workspace.report.html`.

So the framework, bundle, and hydration are already excellent. The home is fast
because **its fetches are cached** (`unstable_cache` on `getWorkspaceTree` /
`getTeamspaces` / `getFavoritePages`) — they never touch the DB on a warm hit.

## The real bottleneck — cross-region DB latency

The slowness users actually feel is on **page create** and **fresh page load** —
both **uncached** paths that hit Postgres directly. Root cause (proven from the
Supabase project list + vercel.json):

- Vercel functions run in **`hnd1` (Tokyo)**.
- Supabase project `xujqivodvrjvdcodhshg` is in **`ap-south-1` (Mumbai)**.

→ Every uncached query crosses ~6,000 km (~80–120 ms RTT). Co-location was only
half done: Vercel moved to Tokyo, but the DB stayed in Mumbai. Cached reads
(home) dodge it; mutations and uncached reads (create, `getWorkspacePage`,
`getPageAncestors`) pay it on every round-trip, stacked.

**The fix is co-location** — move the DB to Tokyo (`ap-northeast-1`). See
`audit/DB-REGION-MOVE-PLAN-2026-06-19.md`.

## Cron warmer — removed

A `/api/warm` cron (every 5 min) was briefly added (commit c4c4475) to mitigate
**idle cold starts**. It was removed: cold start is not the felt problem — the
felt problem is the steady-state cross-region tax on create/load, which a warmer
does nothing for. For cold starts specifically, **Fluid Compute** (Vercel
project → Settings → Functions → Fluid Compute) is the right, zero-overhead fix.

## Code mitigations shipped alongside

- Optimistic create on the workspace home / dialog flows (navigate on a
  client-allocated UUID, create in the background) so "+ New page" no longer
  blocks on the full cross-region round-trip. Matches the proven blank-row
  pattern in `database-table-view.tsx`.

## Still open

- Big databases: first 100 rows SSR, remainder pulled in full client-side (not
  virtualized). Real fix = windowed fetch + `react-virtual`.
- Caching `getWorkspacePage` is deliberately NOT done — it returns live editor
  content; a stale cache would surface as lost/old edits. Co-location is the
  right lever for that path, not caching.
