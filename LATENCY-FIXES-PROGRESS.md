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

## ⏹️ Evaluated and rejected

- **Template default-flag writes** — `createTemplate`, `updateTemplate`,
  `createTemplateFromRow`: the "clear other defaults" UPDATE matches *every*
  template in the database (including the just-written default), so running it
  in parallel with the insert/update would race a default off. **Order-dependent
  → kept sequential** (correctness over a rare-path micro-opt).
- **`computeRollups` "switch to `database_row_values`"** — AGAINST the migration
  direction. `database_rows` is canonical post-Phase 4; `*_row_values` is legacy
  and write-frozen. Do **not** repoint reads there.
- **Region flip (`bom1`)** — real, biggest lever, but infra; deferred by Maryam.

---

## Remaining (optional, low priority)

- Wider audit of board / gallery / list / row-detail views for the same
  relation-title gap (this pass fixed the **table** view, the reported surface).
- Region co-location (`hnd1` → `bom1`) when infra is ready — the one change that
  makes every remaining hop cheap.

---

*Updated 2026-06-26. All ranked TODO items from the creation / template /
inline-&-linked-DB audit are now done or explicitly rejected.*
