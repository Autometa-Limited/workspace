-- Content revision stamp for the Yjs stale-room fix.
--
-- The BlockNote editor renders from a Liveblocks Yjs room, not from
-- workspace_pages.content directly. When something OTHER than the editor writes
-- page.content (an MCP tool: update_workspace_page / create_page_from_template /
-- import_workspace_page_from_markdown), the open/cached room still holds the old
-- doc, so on reload the editor re-seeds the stale Yjs state and the freshly
-- written content "disappears". A server-side room flush can't evict a client's
-- IndexedDB-persisted Yjs cache, so we need the editor to detect "the DB is
-- newer than what my room was seeded from" and reseed.
--
-- content_external_rev is a monotonic stamp bumped ONLY by external (non-editor)
-- content writes. The editor records the rev it last seeded from inside the Yjs
-- doc; on mount it compares and force-reseeds from page.content when the DB rev
-- is newer. Normal collaborative editor saves never touch this column, so the
-- editor never fights its own writes. Default 0 → inert for every page until an
-- external write bumps it.

alter table workspace_pages
  add column if not exists content_external_rev bigint not null default 0;
