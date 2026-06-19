# Cold-start mitigation — 2026-06-19

## Why this exists

Live Lighthouse (desktop) on `https://autometa-workspace.vercel.app/workspace`,
2026-06-19 — **performance 97/100**, warm path:

| Metric | Value |
|---|---|
| First Contentful Paint | 0.3 s |
| Largest Contentful Paint | 0.7 s |
| Total Blocking Time | 20 ms |
| Cumulative Layout Shift | 0 |
| Time to Interactive | 0.7 s |
| Server response (warm) | 100 ms |

Report: `audit/lighthouse/2026-06-19/workspace.report.html`.

So **warm loads are already excellent** — region is co-located (Vercel `hnd1`
Tokyo), server fetches are parallel + cached, the client bundle is aggressively
code-split. The only remaining "slow" users feel is the **first hit after the
function has been idle**: a cold start. The function boots *and* re-opens its
first DB connection across the Tokyo ↔ Supabase link (TLS + pool warm-up). That
path was measured at ~3.9 s cold (vs 0.59 s warm) in the 2026-06-16 scalability
analysis.

## Fix 1 (preferred) — Fluid Compute

Fluid Compute reuses warm instances across invocations natively, which is the
real cure for cold starts on Vercel. It is a **project setting**, not code:

> Vercel dashboard → project `autometa-workspace` → **Settings → Functions →
> Fluid Compute → Enable** → redeploy.

New Vercel projects default it on; older ones may not. If it's already on, the
cron below is largely redundant — keep it only as belt-and-suspenders or remove
it.

## Fix 2 (shipped, plan-independent fallback) — warmer cron

- Route: `src/app/api/warm/route.ts` — pinned to `hnd1`, does the cheapest
  possible real DB round-trip (`select id from workspace_teamspaces limit 1`) so
  it warms **both** the function boot and the DB connection pool. Optional
  `CRON_SECRET` guard (open when unset, zero-config).
- Cron: `vercel.json` → `{ "path": "/api/warm", "schedule": "*/5 * * * *" }`
  (every 5 min keeps one instance + its pool warm; Vercel retires idle instances
  after a few minutes).

**Plan caveat:** sub-daily cron needs Vercel **Pro+**. On Hobby (cron is
daily-only) the warmer can't fire often enough — use Fluid Compute (Fix 1)
instead. Cost on Pro is trivial: ~288 tiny invocations/day.

**Optional hardening:** set `CRON_SECRET` in Vercel env; Vercel cron sends it as
`Authorization: Bearer <CRON_SECRET>`, blocking anyone else from hitting the
endpoint.

## Not the bottleneck (confirmed, don't chase)

- Home/sidebar render — 97 Lighthouse, parallel + cached fetches.
- Bundle / hydration — TBT 20 ms; editor, DB views, comments, pickers all
  `dynamic({ ssr: false })`.
- Tree query — bounded to top-level pages, index-backed, no `content` JSONB.

## Still open (separate, data-driven)

- **Big databases:** first 100 rows SSR (`getDatabaseRowsFirstPage`), but the
  remainder is pulled in full client-side — not virtualized. Only bites a DB
  with thousands of rows. Real fix = windowed fetch + `react-virtual`.
- Measure a heavy *content/database* page with Lighthouse too (this run only
  covered the light home route).
