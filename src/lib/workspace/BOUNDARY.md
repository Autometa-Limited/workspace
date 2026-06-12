# Workspace module boundary

This file is the **definitive boundary** of the Workspace feature (the Notion-style
docs/databases/block-editor system). Goal of "Phase 0": make everything below
self-contained behind one public entrypoint so the whole feature can be lifted
into its own repo + DB later, with only a handful of clearly-marked threads to cut.

> Rule going forward: code **outside** this list must import workspace functionality
> only through the public entrypoint (`@/lib/workspace`), never reach into
> `components/workspace` internals or BlockNote directly. Code **inside** the box
> must not import OKR business logic (tasks/sprints/okrs/kpis/blockers/pipelines).

---

## 1. In the box (moves to the new repo as-is)

**UI** — `src/components/workspace/**` (~65 files): block-editor, comments sidebar,
database views, teamspace UI, page tree, slash menu, etc.

**Routes** — the 8 workspace routes under
`src/app/(dashboard)/org/[orgSlug]/workspace/**`.

**Server logic** (currently scattered in `src/lib/actions/`, all workspace-owned):
`workspace.ts` (~5.9k lines), `workspace-export.ts`, `workspace-links.ts`,
`workspace-preferences.ts`, `synced-blocks.ts`, `comments.ts`, `reactions.ts`,
`block-threads.ts`, `page-permissions.ts`, `page-share-links.ts`,
`markdown-import.ts`, `og-metadata.ts`.

**Workspace lib** — `src/lib/workspace/**` (pending-page-creates, etc.) and the
workspace-only utils: `lib/utils/comment-anchor`, `markdown-detect`,
`md-link-resolver`, `page-slug`, `workspace-figures`.

**DB tables** — `workspace_pages`, `workspace_blocks`, `workspace_databases`,
`database_rows`, `database_properties`, `database_views`, `block_comments`,
`block_references`, `block_reactions`, `block_permissions`,
`workspace_teamspaces`, `workspace_teamspace_members`, `workspace_favorites`,
`workspace_page_favorites`, `workspace_templates`.

**Storage** — the `workspace-files` Supabase bucket (files / images).

**npm deps** — `@blocknote/*`, `@liveblocks/*`, `yjs`, `@dnd-kit/*`.

---

## 2. Shared infra (copy along — generic, no OKR logic)

These are pulled in by the box but are not workspace-specific. In the new repo
they come along as a copy or a small shared package:

- `src/components/ui/**` (shadcn primitives)
- generic `src/lib/utils` helpers (`cn`, formatting)
- Supabase client (`src/lib/supabase/*`)
- `src/lib/actions/notifications.ts` + `src/lib/notifications` + `src/lib/email`
  (generic "notify a person" — touches only `notifications` / `organizations`
  / `people`, zero OKR business tables). The box reaches it only via the local
  `./notify.ts` boundary.
- `src/lib/actions/google-calendar.ts` (generic Google Calendar integration —
  touches only `google_calendar_events` / `google_calendar_tokens`, zero OKR
  business tables; shared with OKR settings). Used by `database-calendar-view`.

---

## 3. OKR threads to cut (the only real coupling — handled in later slices)

| Thread | Where | Plan |
|--------|-------|------|
| **Notifications** | block-editor, comments-sidebar, database-row-detail call `createNotification` (3 sites) | Route through a local `workspace/notify.ts` so the box owns its notify surface (Slice 2) |
| **Cross-links** | OKR-side **only** — `task-workspace-refs.ts`, `components/tasks/delivery-links.tsx`, task detail. Verified: the box imports **no** task/delivery code. The dependency is one-way (OKR → workspace pages). | ✅ Slice 3 — nothing to change **inside the box**. The thread is cut simply by NOT bringing the OKR-side cross-link files to the new repo; in OKR the dangling page reference is dropped or resolved via API. |
| **Teamspace → OKR team** | Code is already identity-agnostic: the ACL runs on the **passed-in `user.team_ids`** — the box makes **no** direct `teams` / `person_teams` query (verified). The only coupling is the DB FK `workspace_teamspaces.team_id → teams.id`. | ✅ Slice 4 — no box code change. In the new DB the FK points at the product's own groups table (or a soft UUID); the caller supplies `user.team_ids` from its own membership. Optionally drop "team" visibility (keep public/private) for v1. |
| **Identity** | `org_id` / `created_by` / `team_id` columns reference OKR `organizations` / `people` / `teams` | In the new DB these point at the product's own account/user/group tables (UUIDs preserved). No code change needed in the box — it already runs on a passed-in context. |

---

## 4. Stays in OKR (the box never touches these)

`tasks`, `sprints`, `company_okrs` / `team_okrs`, `kpis`, `blockers`,
`pipelines`, `workflow_rules`, and everything under `src/lib/core` /
`src/lib/actions` that isn't listed in section 1.

---

## 5. Boundary guard (Slice 5)

`__tests__/boundary.test.ts` enforces this manifest: it fails if any file inside
the box imports OKR business logic (tasks/sprints/okrs/kpis/blockers/pipelines/
retros/standups/periods/teams/core) or imports the OKR notifications action
directly instead of `./notify.ts`. This locks the boundary so future edits can't
silently re-couple the box.

## Phase 0 status

The box is **extraction-ready at the code level** — it imports no OKR business
logic. Findings:
- Slice 2: notifications routed through `./notify.ts` (the only real code change).
- Slice 3: cross-links are OKR-side only — box change: none.
- Slice 4: teamspace ACL already runs on passed-in `user.team_ids` — box change: none.
- Slice 5: guard test green.

**Still mechanical (Phase 1, the actual lift):** a public barrel
(`src/lib/workspace/index.ts`) so OKR stops deep-importing box internals; moving
the files into the new repo; standing up the new Supabase (own account/user/group
tables, UUIDs preserved) + auth + deploy; copying the `workspace-files` bucket.
