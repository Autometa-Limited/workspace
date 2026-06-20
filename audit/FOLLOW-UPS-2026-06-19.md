# Workspace follow-ups — review 2026-06-19 (subah)

Working notes. Nothing here is a live bug blocking users; these are deferred
fixes + one wiring gap, parked so they're not forgotten. All against / after
branch `fix/workspace-polish` (now merged to `main` + deployed).

---

## A. Deferred MCP write-path edge cases (flagged 2026-06-18)

Context: the MCP edge-case audit fixed the big ones already — select/status/
multi_select value normalization across all 3 write paths + `parseOptionList`
crash-guard + 44 edge-case tests are **DONE and shipped**. These 3 remain:

1. **Unknown block type in MCP content** — `update_workspace_page` /
   `create_page_from_template` store `[{type:"fake"}]` raw; the editor can crash
   when seeding directly from `page.content`. The read path (blocks-to-content +
   `StaticBlocksPreview`) already falls back unknown→paragraph, so the risk is
   only the direct `page.content` seed.
   - **Fix:** block-type allowlist. ⚠️ careful — a wrong list breaks valid slash
     blocks (`pageMention`, `databaseEmbed`, `columnList`).

2. **multi_select CSV string** — an agent passing `"Red,Green"` becomes ONE
   bogus tag (no comma split).
   - **Fix (small, safe — do first):** split the string on comma when it matches
     no existing option. *(pre-approved as the "chhota + safe" starter.)*

3. **Duplicate property name** — no `(database_id, name)` uniqueness;
   `create_page_from_template`'s name→id map collapses duplicates → a template
   value routes to the wrong column.
   - **Fix:** uniqueness check in code, or a DB constraint (migration).

Notes:
- Option-less select/status is **INTENTIONAL**, not a bug.
- Atlas board bad data ("adil" org, db `8b4973a7`) already cleaned on cloud.

---

## B. Notification "notify" — email gap (flagged 2026-06-19)

The notify system **is functional** (real DB rows), not UI-only:
- In-app inbox + unread badge + Realtime live-update → working for teamspace
  member-add, workspace invite / access grant, welcome-on-join, and page
  mention/comment/assignment.
- Multi-channel: also fires Google Chat (if webhook set).

**Gap:** email only fires when the caller passes `emailContext` (+ a fresh in-app
row + prefs allow). **Page events** (mention/comment/assignment) pass it →
email works. **Teamspace-membership / invite events** do NOT pass `emailContext`
→ those are in-app + Google Chat only, **no email**.

- **Decision needed:** do we want email for "added to teamspace" / "access
  granted" / invite events too?
- **If yes — fix:** pass an `emailContext` from the teamspace-add / invite call
  sites in `src/lib/actions/workspace.ts` (the `createNotification(...)` calls
  ~L406 and ~L1139) through the `@/lib/workspace/notify` boundary.
- Brand-new (not-yet-a-user) invites have no `people` row to notify at invite
  time — their in-app notif fires as the welcome on join (by design).

---

## C. Live smoke-check (manual, 2 min)

Deployed to https://autometa-workspace.vercel.app from `main` (build clean,
1115 unit + 2 e2e green). Worth a human click-through:
- Create a teamspace → open the icon button → pick an icon + color + Outline →
  Create → confirm the chosen glyph shows on the sidebar row.
- Open an existing teamspace → Settings → General → change its icon/color →
  confirm the sidebar updates live.

---

## Status of this session's work (all DONE / shipped)
- Teamspace icon picker (color + filled/outline) — create dialog + existing
  teamspace settings.
- `update_teamspace` MCP tool (display-only: name + icon; ACL stays UI-only).
- Notify boundary restored (inbox/sidebar route through `@/lib/workspace/notify`).
- Unit suite 1115 green; e2e icon golden paths 2 green.
- PR #16 merged → `main` synced → built → deployed.
- Migrations: all 7 applied (00001 `home_illustration` applied via MCP this
  session; 00002–00007 already present).

---

## D. Pending after the 2026-06-19 (evening) session

That session shipped PR #17 (row virtualization, member delete permissions,
invite/sidebar UX, invite notification) → merged to `main` → deployed. These
items were NOT done and are parked here:

### Blocked
- [ ] **DB region move → Tokyo (`ap-northeast-1`)** — the real fix for the
  create/load slowness (currently Vercel Tokyo ↔ Supabase Mumbai cross-region).
  BLOCKED on Autometa Supabase org create-permission (owner = Maryam). Plan:
  `audit/DB-REGION-MOVE-PLAN-2026-06-19.md`.

### Bugs / investigations
- [ ] **Page typing lag** (reported on all pages). `content-visibility: auto` is
  present + saves are debounced. Next: try `.bn-block-outer:focus-within {
  content-visibility: visible }` and profile to find the real cause.
- [ ] **Invited-member deactivation root-cause** — invited member `c9dfe88d` went
  `is_active=false` (invite creates active; `access_expires_at` was null). What
  deactivated it? Still unexplained.
- [ ] **Re-test invite flow clean** — maryams91101 was fully wiped (auth + people
  + own empty org + invites). Re-invite → Google sign-in → confirm single org
  (no duplicate), correct inbox, and the "X invited you" notification.

### Architecture / UX improvements (not bugs)
- [ ] **Default-org resolution** for multi-membership users — prefer last-selected
  / most-recent / invited org, not the user's oldest own org (so invitees land
  in the invited workspace, not their empty self-serve one). Idempotency itself
  is sound; this is about which org you default into.
- [ ] **Disambiguate same-named orgs** in the workspace switcher (show owner /
  email) — two orgs can auto-derive the same name from the display name.

### Consistency / cleanup
- [ ] **Extend delete-denied UX** — the dashed cheeky `toastDeleteDenied()` +
  owner-only delete hiding currently only apply on the home. Plug into the
  sidebar per-page delete, page-header delete, and table/board row delete.
- [ ] **Virtualize the share-page row fetch** (`/share/[token]`) — last unbounded
  `database_rows` read (server-rendered public view; adapt the chunked approach).
