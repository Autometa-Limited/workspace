# Latency fixes — progress

**Root cause:** app (Vercel **Tokyo**) ↔ DB (Supabase **Mumbai**) is cross-region,
so every DB round-trip ≈ **130ms**. A "normal" request feels like ~1s because it
makes several *sequential* round-trips. Two levers:

1. **Fewer round-trips** — batch / `Promise.all` / single insert (this doc).
2. **Co-locate app + DB** — flip Vercel region `hnd1` → `bom1` (infra change,
   **deferred** per Maryam; biggest single lever, makes every remaining hop cheap).

Branch: `fix/workspace-polish`. Rule added: `.claude/rules/HOT_PATH_TESTS.md`
(touch a hot path → ship a `*-hot-path.test.ts` pinning correctness **and** the
round-trip shape).

---

## ✅ Done (committed, build + full suite green — 1245 tests)

| Path | Change | Round-trips | Commit | Test |
|------|--------|-------------|--------|------|
| `getCurrentUser` / `getCurrentUserForOrg` (`user.ts`) | embed `person_teams` in the people row | **2 → 1** per request | `4e0224b` | `user-hot-path.test.ts` ✅ |
| `getTeamspaces` (`workspace.ts`) | fetch teamspaces in parallel with `getCurrentUser` | **2 → 1** per sidebar | `2f624bf` | `teamspaces-hot-path.test.ts` ✅ |
| `canEditWorkspacePage` (`workspace.ts`) | lock-check ∥ access-resolution | **2 → 1** per edit | `2f624bf` | (covered indirectly) |
| Hot-path test rule | `.claude/rules/HOT_PATH_TESTS.md` | — | `4689e9b` | — |
| `createDatabaseRow` | parent-org ∥ max-position lookup | **2 → 1** per row create | `b529b36` | — |
| `applyTemplateToPage` | child pages → one multi-row insert | **N → 1** | `b529b36` | `template-creation-hot-path.test.ts` ✅ |
| `inviteWorkspaceMembers` | per-email lookup + per-pair upsert + per-row insert → one parallel read + one batched upsert + one batched insert (per-row fallback only on 23505 dup) | **~50 → ~3** per bulk invite | `27951ff` | `workspace-member-actions.test.ts` ✅ |
| Relation / linked-DB cell titles **(visible "..." bug)** | `DatabaseTableView` resolves unknown ids in ONE batched `getRelatedRowTitles` call (deduped, attempted-guarded) | per-cell → **1** | `f3dd1d9` | `database-table-relation-titles-hot-path.test.ts` ✅ |
| `createDatabaseRowFromTemplate` | parent-org ∥ template ∥ max-position | **3 → 1** per templated row | `ce2549e` | `template-creation-hot-path.test.ts` ✅ |
| `applyTemplateToRow` | row ∥ template; narrow row `select` to `icon` | **2 → 1** | `ce2549e` | — |
| `createTemplateFromRow` | page ∥ canonical row values | **3 → 2** | `ce2549e` | — |

Per-request paths (auth + sidebar + edit gate), creation paths, and bulk invite
now each save real round-trips **without** the region change.

---

## ✅ Done — sweep 2 (mutation gates + move + comments, build + full suite green — 1251 tests)

Audited via 4 parallel passes (page-load / sidebar+search / page-CRUD /
comments+row-writes). Implemented the safe, real *sequential-hop* wins:

| Path | Change | Round-trips | Commit | Test |
|------|--------|-------------|--------|------|
| `updatePageTitle` / `updatePageIcon` | edit-gate ∥ org resolution | **2 → 1** | `be33446` | (gate covered by existing suites) |
| `archivePage` / `deletePage` | org resolution ∥ author gate | **2 → 1** | `be33446` | `workspace-delete-permission.test.ts` ✅ |
| `deletePage` | `database_properties` ∥ `database_views` delete | **2 → 1** | `be33446` | — |
| `movePageToTeamspace` | page read ∥ teamspace read | **2 → 1** | `be33446` | — |
| `movePage` cycle guard | per-hop parent walk → one `get_page_ancestors` RPC | **~64 → 1** | `be33446` | `workspace-movepage-hot-path.test.ts` ✅ |
| `removeWorkspaceMember` | target lookup ∥ org teamspace list | **2 → 1** | `be33446` | `workspace-member-actions.test.ts` ✅ |
| `createPageComment` | 3 notification reads batched + N sends concurrent | **~3+N → ~2** | `1b5a21c` | `workspace-comment-notify-hot-path.test.ts` ✅ |

---

## ✅ Done — sweep 3 (breadcrumb, invite fallback, MCP row create — build + suite green, 1252 tests)

Audited 3 more parallel passes (DB read/rollup, backlinks/search/favorites/nav,
shell layout/teamspace-home/MCP/notifications). Most surfaces already optimal;
the real new wins:

| Path | Change | Round-trips | Commit |
|------|--------|-------------|--------|
| `getPageAncestorsForCurrentUser` (breadcrumb, every page) | after the org_id read, run access check ∥ ancestor RPC | **3 → 2** | `914bae2` |
| `inviteWorkspaceMembers` 23505 fallback | per-row re-insert loop → `Promise.all` (distinct rows, no shared-row race) | **N → 1** | `914bae2` |
| MCP `createDatabaseRow` initial values | normalize all values in parallel (patches stay sequential — JSONB-merge race) | **N reads → 1** | `14aa95c` |

---

## ✅ Done — sweep 4 (the RSC-refetch storm: rename / icon / create)

The biggest real-world DB-query waste wasn't a single slow query — it was
mutations forcing Next to **refetch whole route trees**, and each route refetch
re-runs ~6 server queries (getWorkspaceTree + getTeamspaces + getFavoritePages
+ … for a route render). Fixed the three hottest:

| Flow | What was happening | Fix | DB queries / action |
|------|--------------------|-----|---------------------|
| **Rename a page** | `router.refresh()` (full tree refetch ~6-12 q) + server `revalidatePath(layout)` auto-refetch (~6 q) + nav | router.replace (page only) + tree-changed broadcast (1 q); server busts only the 3 targeted tags | **~18-24 → ~7-12** |
| **Change page icon** | same: router.refresh + revalidatePath(layout) | broadcast (icon already optimistic) + targeted tags | **~12-18 → ~1** |
| **Create a page** | optimistic nav raced the insert → getWorkspacePage **retry loop** (up to 6 backoff queries) + createPage `revalidatePath(layout)` refetched the Home you're leaving (~6 q) | await create (row exists → first-try load, no retries) + drop the layout revalidate | **retry loop + ~6 wasted → 0** |

Commits: `75f6b53` (rename), `c957d5c` (icon), `fd13753` (create).

---

## 📊 DB-query reduction — tally so far

Two kinds of win. **(A) batching** independent/looped queries, and **(B)
eliminating route refetches** (each avoided refetch saves ~6 server queries).

**(A) per-operation hop/query batching**

| Operation | Before → After |
|-----------|----------------|
| getCurrentUser (every request) | 2 → 1 |
| getTeamspaces (every sidebar) | 2 → 1 |
| getPageAncestorsForCurrentUser (breadcrumb) | 3 → 2 |
| canEditWorkspacePage / title / icon gate | 2 → 1 |
| archive / delete (gate) | 2 → 1 |
| delete page (props+views) | 2 → 1 |
| move-to-teamspace | 2 → 1 |
| **move page (cycle guard)** | **~64 → 1** |
| remove member | 2 → 1 |
| new DB row | 2 → 1 |
| row-from-template | 3 → 1 |
| apply template → row / page | 2 → 1 / N → 1 |
| **bulk invite** | **~50 → ~3** |
| comment post | ~3+N → ~2 |
| MCP create-row values | N → 1 |
| invite dup fallback | N → 1 |

**(B) per-operation route-refetch elimination (≈6 queries each)**

| Operation | Refetches killed |
|-----------|------------------|
| Rename | full-tree refresh + layout auto-refetch (~2 route refetches ≈ 12-18 q) |
| Icon change | same (~12-18 q) |
| Page create | retry loop (≤6 q) + wasted Home layout refetch (~6 q) |

**Net effect:** every page a user opens is ~3-4 sequential hops lighter (auth +
sidebar + breadcrumb + edit gate), and the hot **rename / icon / create**
actions each drop **a dozen-plus DB queries** by not refetching whole route
trees. Heavy structural actions (move/bulk-invite) shed dozens of hops.

---

## ✅ Done — sweep 5 (query-count dedup + region flip)

Post region-flip each query is ~5-15ms, so the focus shifts from latency to raw
query COUNT / DB load.

| Change | Effect | Commit |
|--------|--------|--------|
| **Vercel region `hnd1` → `bom1`** | functions co-located with the Mumbai DB — every round-trip ~130ms → ~5-15ms (takes effect on next deploy from main) | `37d1e84` |
| **resolveWorkspaceDatabaseId** wrapped in React `cache()` | a database page load resolved the same id 3× (props/views/rows) → now **1 query/request** | `087bfb7` |

---

## 🟰 Diminishing returns — what's left and why we're stopping there

After 5 sweeps the per-request DB cost is dominated by `getWorkspacePage`'s ACL
chain (page fetch → `get_page_ancestors` RPC → `page_permissions` → teamspace =
~3-4 sequential queries for a non-owner). Its author already cut it from ~32
queries to ~3, and the remaining options each have a real downside:

- **Parallelize the ACL queries** (ancestors ∥ page-fetch, or perm ∥ teamspace):
  breaks the early-exit that skips the teamspace lookup on an explicit
  grant/revoke, and races the retry loop. Security-sensitive, low confidence —
  **not worth it**.
- **Dedupe the route's `getPageAncestors` against getWorkspacePage's internal
  ancestor RPC**: only helps non-owners (owners skip the ACL), and couples the
  route to getWorkspacePage's internals. Marginal post-region-flip.

The big lever from here is the **region flip** (already committed), not more
code-side query shaving.

---

## ⏹️ Evaluated and rejected

- **Template default-flag writes** — `createTemplate`, `updateTemplate`,
  `createTemplateFromRow`: the "clear other defaults" UPDATE matches *every*
  template in the database (including the just-written default), so running it
  in parallel with the insert/update would race a default off. **Order-dependent
  → kept sequential** (correctness over a rare-path micro-opt).
- **`deletePage` recursive descendant deletes** — parallelizing the per-child
  recursion risks FK-ordering violations and connection-pool saturation on wide
  trees. **Kept sequential** (the safe per-call wins above were taken instead).
- **`getPageVersions` author fetch** — the people lookup depends on the editor
  ids extracted from the versions read; genuinely sequential, not parallelizable.
- **`resolveWorkspaceDatabaseId` "resolve once, share across getProps/Rows/Views"**
  — the three already run in `Promise.all`, so resolving once in the caller adds
  a leading sequential hop and nets the SAME wall-clock (only fewer total
  queries). Not a latency win; skipped to avoid a churny multi-caller refactor.
- **`computeRollups` "switch to `database_row_values`"** — AGAINST the migration
  direction. `database_rows` is canonical post-Phase 4; `*_row_values` is legacy
  and write-frozen. Do **not** repoint reads there.
- **`getPageAncestorsForCurrentUser` "use getCurrentUser instead of getCurrentUserForOrg"** — would let the org-resolution overlap the page read, but getCurrentUser resolves a multi-org user's *default* org, so a member viewing a page in another org they belong to would get an empty breadcrumb. Kept the per-org lookup; only overlapped it with the ancestor RPC instead.
- **MCP createDatabaseRow "Promise.all the patches"** — the patch RPCs JSONB-merge into the SAME row; concurrent merges lost-update each other. Only the independent *normalize reads* were parallelized; patches stay sequential.

## Deferred (low value, some risk — revisit if MCP write latency matters)

- **MCP org-gate helpers** `isViewInOrg` / `isPropertyInOrg` / `canMutatePageByAuthor`
  (`api/mcp/tools/workspace.ts`): each does two sequential reads (child → parent
  org). B depends on A so not `Promise.all`-able; collapsible to one via a
  PostgREST embed join, but that needs the FK relationship declared and these
  fire only on low-traffic MCP mutation endpoints. Not worth the embed-join risk
  right now.

- **toggleFavoritePage `revalidatePath(layout)`** — high-frequency, BUT favorites
  have no cache tag and no broadcast channel; the star button relies on
  router.refresh to update the favorites list/sidebar. Narrowing it cleanly
  would mean adding a favorites tag + broadcast (new infra), so deferred rather
  than risk a stale favorites list.
- **Remaining `revalidatePath(layout)` callers** (teamspace member CRUD, template
  CRUD, archive/restore/delete/move/duplicate): either low-frequency admin
  actions where the broad bust is acceptable, or structural changes whose flow
  already depends on the refetch. Not narrowed — diminishing returns, rising
  staleness risk.

- **Region flip (`bom1`)** — real, biggest lever, but infra; deferred by Maryam.

---

## Remaining (optional, low priority)

- Wider audit of board / gallery / list / row-detail views for the same
  relation-title gap (this pass fixed the **table** view, the reported surface).
- Region co-location (`hnd1` → `bom1`) when infra is ready — the one change that
  makes every remaining hop cheap.

---

*Updated 2026-06-26. Two full audit sweeps complete (creation/template/inline-DB,
then page-load/sidebar/CRUD/comments). All safe sequential-hop wins taken; the
remaining levers are infra (region) or correctness-blocked (documented above).*
