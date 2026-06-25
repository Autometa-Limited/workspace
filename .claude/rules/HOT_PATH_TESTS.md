# Rule: hot paths get a test — every time you touch one

The DB is cross-region from the app (~130ms per round-trip), so latency is
dominated by **how many sequential DB round-trips a request makes**. A "hot
path" is any code that runs on (nearly) every request or navigation:

- auth / identity resolution — `getCurrentUser`, `getCurrentUserForOrg`
- sidebar + navigation data — `getTeamspaces`, the workspace tree, favourites
- per-page load — `getWorkspacePage`, ancestors, database rows/properties/views
- per-mutation gates — `canEditWorkspacePage`, ACL / `getViewerAccessForPage`

## When you change a hot path, you MUST

1. **Reduce round-trips, don't add them.** Prefer one query (join / embed /
   single RPC) or `Promise.all` for independent queries over sequential
   `await`s. Never introduce an N+1 (a query inside a `for`/`map` over rows).
2. **Add or update a test that pins BOTH:**
   - **correctness** — the behaviour that must survive (e.g. team ids exclude
     left teams; teamspace visibility filtering; locked pages reject edits), and
   - **the perf guarantee** — assert the round-trip shape, e.g. "no separate
     `person_teams` query" by recording `from(<table>)` calls in the mock.
3. Name the test file `*-hot-path.test.ts` so the intent is obvious.

## Why pin the perf guarantee, not just correctness

A future edit can silently re-introduce a second query (or an N+1) without
breaking any correctness assertion — the data is still right, it's just slow
again. Recording the queried tables / call count makes that regression fail the
suite instead of shipping a quiet latency creep.

## Examples in-repo

- `src/lib/actions/__tests__/user-hot-path.test.ts` — `getCurrentUser` derives
  team ids from the embedded `person_teams` and asserts **no** separate
  `person_teams` round-trip.
- `src/lib/actions/__tests__/teamspaces-hot-path.test.ts` — `getTeamspaces`
  visibility filtering (owner override, team/private/members modes, expired
  member rows) survives the parallel-fetch refactor.

Region co-location (app next to DB) is the other half of the latency fix, but
it's an infra change — this rule is about keeping the *code* honest so the gains
don't regress.
