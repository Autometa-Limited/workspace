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

## ✅ Done (committed, build + tests green)

| Path | Change | Round-trips | Commit | Test |
|------|--------|-------------|--------|------|
| `getCurrentUser` / `getCurrentUserForOrg` (`user.ts`) | embed `person_teams` in the people row | **2 → 1** per request | `4e0224b` | `user-hot-path.test.ts` ✅ |
| `getTeamspaces` (`workspace.ts`) | fetch teamspaces in parallel with `getCurrentUser` | **2 → 1** per sidebar | `2f624bf` | `teamspaces-hot-path.test.ts` ✅ |
| `canEditWorkspacePage` (`workspace.ts`) | lock-check ∥ access-resolution | **2 → 1** per edit | `2f624bf` | (covered indirectly) |
| Hot-path test rule | `.claude/rules/HOT_PATH_TESTS.md` | — | `4689e9b` | — |
| `createDatabaseRow` (`workspace.ts:3856`) | parent-org ∥ max-position lookup | **2 → 1** per row create | `b529b36` | ⏳ TODO |
| `applyTemplateToPage` (`workspace.ts:4087`) | child pages → one multi-row insert | **N → 1** | `b529b36` | ⏳ TODO |

Per-request paths (auth + sidebar + edit gate) now each save ~130–260ms **without**
the region change.

---

## ⏳ TODO (next session)

Ranked by impact. All file:line refs are in `src/lib/actions/workspace.ts` unless noted.

1. **🔴 `inviteWorkspaceMembers` N+1** (`:1119`) — nested loops: per-email people
   lookup + per-(email×teamspace) upsert + per-row invite insert. Bulk invite
   (10 emails × 5 teamspaces) ≈ **~50 sequential hops (~6s)**.
   **Fix:** one `.in(email)` people lookup → batch `upsert` members → batch
   `insert` invites = ~3 hops. *Heaviest win, but control-flow refactor —
   keep `teamspace-invite.test.ts` + `workspace-invite.test.ts` green.*

2. **🟠 Relation / linked-DB cell titles — VISIBLE BUG, not just latency**
   (`src/components/workspace/database-table-view.tsx:394`). `getRelatedRowTitles`
   (`workspace.ts:3812`) exists but is **never called**, so `relatedRowTitles`
   is always undefined → read-only relation cells render **"..."** instead of the
   related row's title (editable picker survives via its `options` fallback).
   **Fix:** call `getRelatedRowTitles` once (batched `.in(id)`) in the row loader
   and thread `relatedRowTitles` through to the table view. Correctness + 1 hop.

3. **🟡 `applyTemplateToRow` (`:4364`) / `createDatabaseRowFromTemplate` (`:4171`)**
   — independent reads done sequentially (row+template fetch; parent+position),
   plus a couple `select("*")` that can be narrowed. **Fix:** `Promise.all` the
   independent pairs; select only used columns.

4. **🟡 Template default-flag writes** — `createTemplate` (`:4546`),
   `updateTemplate` (`:4773`), `createTemplateFromRow` (`:4650`): "clear other
   defaults" UPDATE + the insert/update are independent → `Promise.all` (2 → 1).
   Rare actions, low risk.

5. **⚪ Add tests** for the `b529b36` fixes (createDatabaseRow Promise.all shape;
   applyTemplateToPage single batched insert).

### Rejected / out of scope
- **`computeRollups` "switch to `database_row_values`"** — AGAINST the migration
  direction. `database_rows` is canonical post-Phase 4; `*_row_values` is legacy
  and write-frozen. Do **not** repoint reads there.
- **Region flip (`bom1`)** — real, biggest lever, but infra; deferred by Maryam.

---

*Generated 2026-06-26. Audited via 3 parallel passes over creation / template /
inline-&-linked-DB paths.*
