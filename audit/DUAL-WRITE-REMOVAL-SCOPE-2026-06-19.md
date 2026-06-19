# Scope — removing the legacy dual-write for database rows (Phase 5 → 6)

> Question: can we stop writing rows to the legacy `workspace_pages` and run on
> the new `database_rows` only? Yes — this is what Phase 5/6 is for. This maps
> how big it is and what it touches. **Not a one-off; a staged migration.**

## How the dual-write actually works (proven from DB triggers)

The app writes rows to **`workspace_pages` (legacy) as the canonical target**;
the new schema is kept in sync by **DB triggers** (not app code). Reads come
from the new schema. So today: *legacy = write-master, new = read-side*, both in
the same DB.

Triggers doing the mirroring (on `workspace_pages`, all fire the dual-write):
- `workspace_pages_mirror_insert_trigger` (AFTER INSERT) → creates the
  `database_rows` row. (migration 00102)
- `workspace_pages_mirror_metadata_trigger` (AFTER UPDATE) → syncs title/icon/
  position/archive into `database_rows`.
- `workspace_pages_mirror_blocks_trigger` (AFTER INSERT/UPDATE) → mirrors page
  body into the block schema; paired with `database_rows_replay_blocks_trigger`
  (AFTER INSERT on `database_rows`).

Core (NOT dual-write, must stay): `workspace_pages_path_maintenance`,
`*_rewrite_*_path` (ltree ancestor paths), `*_last_edited_by`, `*_updated_at`.

That's why `legacy_rows == mirror_rows == 1520` and **drift = 0** — the triggers
keep them identical. The cost the dual-write adds is: **2× writes + ~2× storage
for rows/blocks** (reads are NOT doubled; triggers run in-DB, same transaction —
no network/cross-region cost).

## Why it's not trivial for rows: a row IS a page

In the legacy model a database row lives in `workspace_pages`
(`page_type='database_row'`) precisely so it can behave like a page — open it,
give it body **blocks**, **comments**, **backlinks**, **ancestors/breadcrumb**,
**sub-pages**, ltree **path**. Many features still read a row *as a page* from
`workspace_pages`:

- Opening a row → `getWorkspacePage` (reads `workspace_pages`) → row-detail page
- Breadcrumb → `getPageAncestors` (ltree on `workspace_pages`)
- Row body → `workspace_blocks.page_id` → `workspace_pages`
- `getRowSubpages`, `getRowValues`, search, backlinks

**Stop the legacy write → these break (row won't open: getWorkspacePage → null →
404) unless they first read rows from `database_rows`.** That migration is the
real work, and it's why Phase 5/6 isn't done yet.

## What touches rows (inventory)

Row **mutation** paths (today write `workspace_pages`, rely on triggers to
mirror): `createDatabaseRow`, `createDatabaseRowFromTemplate`,
`updateDatabaseRowPosition`, `applyTemplateToRow`, `duplicatePage`, `movePage`,
`archivePage`, `deletePage`, `deleteRow`, `reorderWorkspacePages`. (`updateRowValue`
already writes `database_rows` directly.)

Row **read** paths still on legacy: `getWorkspacePage`, `getPageAncestors`,
`getDatabaseRowsImpl` legacy branch (already prefers `database_rows` when
`WORKSPACE_READ_DATABASE_ROWS` is on), `getRowSubpages`.

Already on the new schema (good — large surface done): MCP tools
(`app/api/mcp/tools/workspace.ts` ~7 sites), share page, Google calendar-sync,
and most reads via `database_rows`.

## Wrinkle: the trigger SQL isn't in this repo

`grep` of `notion-clone/supabase/migrations/` finds **no** mirror-trigger file —
the migration that created them (00102 etc.) was applied to the DB directly
(SQL editor), so the trigger definitions live only in the database. Any Phase 5
work must capture the current trigger bodies from the DB first (so we know
exactly what to retire and can roll back), and land the retire/replace as a real
migration file.

## Phased plan to remove it (rows)

1. **Confidence gate** — confirm `database_rows` has full parity for everything a
   row-as-page needs (blocks, comments, ancestors, sub-pages, path). Reads are
   already switched (Phase 4 ✅); verify nothing reads rows *only* from legacy.
2. **Flip the write-master** — rewrite the row mutation paths above to write
   `database_rows` (+ block schema) directly instead of `workspace_pages`.
3. **Migrate row-as-page reads** — `getWorkspacePage` / `getPageAncestors` /
   `getRowSubpages` to resolve a `database_row` from `database_rows` (+ a path/
   ancestor source that doesn't depend on the legacy ltree column).
4. **Retire the mirror triggers** — drop `*_mirror_insert/metadata/blocks` (as a
   committed migration, with their captured definitions for rollback). Keep core
   path/last_edited/updated_at triggers.
5. **Soak** — run with legacy untouched-but-unwritten for a while; verify no
   code path errors on missing legacy rows.
6. **Phase 6 — drop legacy** — drop `database_row_values`, and the
   `database_row` rows from `workspace_pages` (or the table split), once nothing
   reads them.

## Risk / effort

- **Effort: large.** It's effectively finishing the rows half of the Notion-
  parity migration — touches ~10 mutation paths + the page-detail read path +
  DB triggers + a migration to retire them. Each row-as-page feature (blocks,
  comments, backlinks, ancestors) needs re-verification.
- **Risk: high if rushed** — a row that won't open (404), lost block bodies, or
  broken breadcrumbs are the failure modes. Needs the confidence gate + soak +
  rollback (keep legacy data until Phase 6).
- **Reward right now: low** — data is tiny (1,520 rows), so the dual-write's
  absolute cost is negligible (one extra in-DB insert per write; reads already
  single-schema). It does **not** contribute to the create/load latency we were
  chasing (that's cross-region).

## Recommendation

**Defer as a deliberate, standalone migration — don't rush it.** The overhead is
real but tiny at current scale, and a botched flip breaks row opening. Do it
when (a) the new schema's row-as-page parity is verified end-to-end, and (b) it's
scheduled with a soak window — ideally bundled with the standalone-workspace
extraction (which already plans its own clean schema). Until then the triggers
are a safe, drift-free safety net.
