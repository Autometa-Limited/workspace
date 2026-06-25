"use client";

import { createContext, useContext, useState, useEffect, memo } from "react";
import { createReactBlockSpec } from "@blocknote/react";
import Link from "next/link";
import type {
  WorkspacePage,
  DatabaseProperty,
  DatabaseView,
  DatabaseTemplate,
} from "@/lib/actions/workspace";
import {
  getDatabaseProperties,
  getDatabaseRowsFirstPage,
  getDatabaseRowsPage,
  getDatabaseTemplates,
  getDatabaseViews,
  getWorkspacePage,
} from "@/lib/actions/workspace";
import type { SimplePerson } from "@/lib/types/people";
import { cacheGet, cacheSet } from "@/lib/cache/idb";
import { cacheKeys } from "@/lib/cache/keys";
import { DB_MUTATED_EVENT } from "./db-events";
// DatabaseViewWithFilters lives in workspace-page-client.tsx today.
// Importing it here closes a cycle (workspace-page-client → block-editor
// → mention → database-embed-block → workspace-page-client) but the
// reference is only consumed inside JSX at render time, so module-init
// evaluation order is safe — both modules complete before any render
// call resolves the binding.
import { DatabaseViewWithFilters } from "./workspace-page-client";

// Context to pass app-level data into the block renderer
//
// `prefetchedEmbeds` is a Map keyed by databaseId. When the parent
// page route pre-fetches a database's (page, props, rows, views)
// server-side, that data lands here and DatabaseEmbedRenderer uses it
// as initial state — the renderer skips its "Loading database..."
// spinner and paints the kanban / table on first mount. The
// stale-while-revalidate effect still runs in the background so the
// row count stays live, but the user never sees an empty embed box.
export const DatabaseEmbedContext = createContext<{
  orgSlug: string;
  orgId?: string;
  people?: SimplePerson[];
  prefetchedEmbeds?: ReadonlyMap<
    string,
    {
      page: { id: string; title: string; icon: string | null };
      properties: unknown[];
      rows: unknown[];
      values: Record<string, Record<string, unknown>>;
      views: unknown[];
      templates?: unknown[];
    }
  >;
}>({ orgSlug: "" });

// Lazy imports to avoid circular dependencies
let DatabaseTableView: React.ComponentType<any> | null = null;
let DatabaseBoardView: React.ComponentType<any> | null = null;
let DatabaseCalendarView: React.ComponentType<any> | null = null;

// Set to true once loadViews() has resolved at least once. Lets renderer
// instances mounted after the modules are cached skip their "wait for
// modules" gating and render synchronously — important for the prefetch
// path where the effect doesn't need to fetch data, only to wake React
// after the initial async module-load.
let viewModulesReady = false;

async function loadViews() {
  if (!DatabaseTableView) {
    const [table, board, calendar] = await Promise.all([
      import("./database-table-view"),
      import("./database-board-view"),
      import("./database-calendar-view"),
    ]);
    DatabaseTableView = table.DatabaseTableView;
    DatabaseBoardView = board.DatabaseBoardView;
    DatabaseCalendarView = calendar.DatabaseCalendarView;
  }
  viewModulesReady = true;
}

// The renderer component that fetches and displays an embedded database.
//
// Linked-view callers can pass `viewTypeOverride` and/or `titleFilter` to
// render the SAME source database with their own view + filter, independent
// of the source's stored views. Without these, the renderer behaves as
// before and shows the source's views/all rows (used by /database inline
// embeds where the source IS the view).
export const DatabaseEmbedRenderer = memo(function DatabaseEmbedRenderer({
  databaseId,
  viewTypeOverride,
  titleFilter,
  // After this long still loading, the skeleton is replaced by the
  // "taking longer…" Retry notice. Overridable so tests don't wait 7s.
  slowThresholdMs = 7000,
}: {
  databaseId: string;
  viewTypeOverride?: "table" | "board" | "calendar";
  titleFilter?: string;
  slowThresholdMs?: number;
}) {
  const { orgSlug, orgId, people, prefetchedEmbeds } =
    useContext(DatabaseEmbedContext);
  // Server-prefetched data lookup — see DatabaseEmbedContext comment.
  // When the route pre-fetched this databaseId, we boot straight into a
  // rendered state and skip the loading spinner. Cast through unknown
  // because the context type carries lossy `unknown[]` shapes for
  // type-portability across the BlockEditor boundary; the route writer
  // (page.tsx) and the consumer here agree on the concrete shape.
  const prefetched = prefetchedEmbeds?.get(databaseId) ?? null;
  const [loading, setLoading] = useState(!prefetched);
  const [page, setPage] = useState<WorkspacePage | null>(
    (prefetched?.page as WorkspacePage) ?? null,
  );
  const [properties, setProperties] = useState<DatabaseProperty[]>(
    (prefetched?.properties as DatabaseProperty[]) ?? [],
  );
  const [rows, setRows] = useState<WorkspacePage[]>(
    (prefetched?.rows as WorkspacePage[]) ?? [],
  );
  const [values, setValues] = useState<Record<string, Record<string, unknown>>>(
    prefetched?.values ?? {},
  );
  const [views, setViews] = useState<DatabaseView[]>(
    (prefetched?.views as DatabaseView[]) ?? [],
  );
  const [activeViewId, setActiveViewId] = useState(
    ((prefetched?.views as DatabaseView[] | undefined)?.[0]?.id as string) ??
      "",
  );
  const [viewsLoaded, setViewsLoaded] = useState(!!prefetched);
  // Templates power the "New ▼" row-creation dropdown in
  // DatabaseViewWithFilters — the kanban toolbar's New button opens a
  // picker listing the database's workspace_templates. Without these
  // the user only sees a blank-row option and can't pick "Video
  // Template" / "Short Form Template" etc.
  const [templates, setTemplates] = useState<unknown[]>(
    (prefetched?.templates as unknown[] | undefined) ?? [],
  );
  // DatabaseTableView / DatabaseBoardView / DatabaseCalendarView are
  // lazy-imported module-level refs (see loadViews above). React doesn't
  // re-render when those refs change, so we mirror their readiness into
  // local state. On the prefetch path the data is already populated but
  // the modules might still be in flight; this state delays content
  // render until the view component is ready, while the heading + tabs
  // paint immediately.
  const [modulesReady, setModulesReady] = useState(viewModulesReady);

  // Anti-"stuck skeleton": on a cold serverless/DB start the embed's five
  // fetches can take 10s+, leaving the user staring at an indefinite pulse
  // (which reads as "broken — can't edit"). After a threshold we swap the
  // skeleton for a "taking longer…" notice with a manual Retry, so the embed
  // is never an infinite skeleton and recovery is one click (the function is
  // almost always warm by then). loadError covers the case where the cold
  // read returns no page at all.
  const [slowLoad, setSlowLoad] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (modulesReady) return;
    let cancelled = false;
    void loadViews().then(() => {
      if (!cancelled) setModulesReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [modulesReady]);

  // Refetch when this database is edited from its own embedded table (rename a
  // column, add/delete a property, change type, etc.). Those edits persist on
  // the server but this renderer holds its own fetched copy, so without this
  // signal the change wouldn't show until a full reload. See db-events.ts.
  useEffect(() => {
    if (!databaseId) return;
    const onMutated = (e: Event) => {
      const detail = (e as CustomEvent<{ databaseId?: string }>).detail;
      if (detail?.databaseId === databaseId) setReloadKey((k) => k + 1);
    };
    window.addEventListener(DB_MUTATED_EVENT, onMutated);
    return () => window.removeEventListener(DB_MUTATED_EVENT, onMutated);
  }, [databaseId]);

  useEffect(() => {
    if (!databaseId) return;

    let cancelled = false;
    setSlowLoad(false);
    setLoadError(false);
    const slowTimer = setTimeout(() => {
      if (!cancelled) setSlowLoad(true);
    }, slowThresholdMs);

    async function fetchData() {
      // Stale-while-revalidate against IDB.
      // Cold first visit: cache miss → spinner → fetch → write IDB.
      // Subsequent visits: cache hit → render INSTANTLY (no spinner) →
      //   fetch in background → swap if anything changed.
      // This is the dominant inline-database UX pattern Notion uses;
      // every server-action 4-tuple round-trip becomes a free
      // (synchronous, zero-network) read on revisits.
      await loadViews();

      const [cachedPage, cachedProps, cachedRows, cachedViews] =
        await Promise.all([
          cacheGet<WorkspacePage | null>(cacheKeys.pageMeta(databaseId)),
          cacheGet<DatabaseProperty[]>(cacheKeys.dbProperties(databaseId)),
          cacheGet<{
            rows: WorkspacePage[];
            values: Record<string, Record<string, unknown>>;
          }>(cacheKeys.dbRows(databaseId)),
          cacheGet<DatabaseView[]>(cacheKeys.dbViews(databaseId)),
        ]);

      if (cancelled) return;

      const haveAllCached =
        cachedPage?.data &&
        cachedProps?.data &&
        cachedRows?.data &&
        cachedViews?.data;

      if (haveAllCached) {
        setPage(cachedPage.data as WorkspacePage);
        setProperties(cachedProps.data);
        setRows(cachedRows.data.rows);
        setValues(cachedRows.data.values);
        setViews(cachedViews.data);
        setActiveViewId(cachedViews.data[0]?.id || "");
        setViewsLoaded(true);
        setLoading(false);
      } else {
        setLoading(true);
      }

      const [pageData, props, firstPage, viewsData, templatesData] =
        await Promise.all([
          // Pass orgId from context so the cold path skips the extra
          // org-resolution round-trip (getEffectiveOrgId).
          getWorkspacePage(databaseId, orgId),
          getDatabaseProperties(databaseId),
          // Bounded first paint — pull the rest in chunks below instead of one
          // unbounded select-all (matches the main database page).
          getDatabaseRowsFirstPage(databaseId, 100),
          getDatabaseViews(databaseId),
          // Templates fetched alongside so the "+ New ▼" dropdown in
          // DatabaseViewWithFilters has the workspace_templates list to
          // pick from on cold mounts (no prefetch context available).
          // Page route already passes these via prefetchedEmbeds when
          // available; this fetch is the cold-path fallback.
          getDatabaseTemplates(databaseId),
        ]);

      if (cancelled) return;

      clearTimeout(slowTimer);
      setSlowLoad(false);
      // A cold/transient read can return no page even though the DB
      // exists — surface the Retry notice rather than a misleading
      // empty embed. Keep any cached content already shown above.
      setLoadError(!pageData && !haveAllCached);

      setPage(pageData);
      setProperties(props);
      setRows(firstPage.rows);
      setValues(firstPage.values);
      setViews(viewsData || []);
      setActiveViewId((prev) => prev || viewsData?.[0]?.id || "");
      setTemplates(templatesData ?? []);
      setViewsLoaded(true);
      setLoading(false);

      // Large embedded database: pull the remaining rows in bounded chunks and
      // append, so a big embed never blocks on one unbounded fetch. Accumulate
      // the full set for the write-through cache so revisits stay complete.
      let allRows = firstPage.rows;
      let allValues = firstPage.values;
      if (firstPage.complete === false) {
        let offset = 0;
        for (let i = 0; i < 5000 && !cancelled; i++) {
          const next = await getDatabaseRowsPage(databaseId, offset, 200);
          if (cancelled) return;
          if (next.rows.length > 0) {
            const seen = new Set(allRows.map((r) => r.id));
            const fresh = next.rows.filter((r) => !seen.has(r.id));
            if (fresh.length) {
              allRows = [...allRows, ...fresh];
              allValues = { ...allValues, ...next.values };
              setRows(allRows);
              setValues(allValues);
            }
            offset += next.rows.length;
          }
          if (!next.hasMore) break;
        }
      }

      // Write-through the FULL set so the next mount's cache is complete.
      void Promise.all([
        cacheSet(cacheKeys.pageMeta(databaseId), pageData),
        cacheSet(cacheKeys.dbProperties(databaseId), props),
        cacheSet(cacheKeys.dbRows(databaseId), {
          rows: allRows,
          values: allValues,
        }),
        cacheSet(cacheKeys.dbViews(databaseId), viewsData || []),
      ]);
    }

    fetchData();
    return () => {
      cancelled = true;
      clearTimeout(slowTimer);
    };
  }, [databaseId, orgId, reloadKey, slowThresholdMs]);

  if (!databaseId) {
    return (
      <div className="p-4 text-muted-foreground italic border rounded-lg">
        No database linked
      </div>
    );
  }

  // Body is "not ready" when we're still pulling data on a cold mount
  // (no prefetch + no IDB cache) OR while the lazy view modules are in
  // flight. Either case used to fall through to a blank gap below the
  // heading, which read as "render is broken" — the user couldn't tell
  // if the DB was empty, paused, or loading.
  const isBodyLoading = loading || !modulesReady || !viewsLoaded;

  const activeView = views.find((v) => v.id === activeViewId);

  // Linked-view caller can override the displayed view type independent of
  // the source's stored views. Build a synthetic view so DatabaseViewContent
  // doesn't have to learn about overrides.
  const syntheticView: DatabaseView | null = viewTypeOverride
    ? ({
        id: `__override-${viewTypeOverride}`,
        database_id: databaseId,
        name: viewTypeOverride,
        type: viewTypeOverride,
        // Inherit the source's stored view config of the SAME type so a board
        // override renders the real group-by property + column order (an empty
        // config left the board guessing — stages/columns came out wrong). Fall
        // back to {} (the view's own sensible defaults) when the source has no
        // view of this type.
        config: views.find((v) => v.type === viewTypeOverride)?.config ?? {},
        position: 0,
      } as unknown as DatabaseView)
    : null;
  const effectiveView = syntheticView ?? activeView;

  // Title filter: applied client-side, case-insensitive substring match.
  // Notion's "Search" affordance on linked views does the same — narrows
  // the row set without writing back to the source.
  const trimmedFilter = (titleFilter ?? "").trim().toLowerCase();
  const filteredRows = trimmedFilter
    ? rows.filter((r) => (r.title ?? "").toLowerCase().includes(trimmedFilter))
    : rows;

  // Notion-parity styling: no surrounding border / card / scroll cap.
  // The embed flows directly into the editor — title reads as a heading,
  // view tabs sit beneath it, and the kanban / table extends to its
  // natural height. Page content above and below the embed lives in the
  // same single editor, so the user can type, drop blocks, and scroll
  // through everything as one continuous document (matches Notion's
  // inline database embed, not a card widget pinned in the middle).
  return (
    <div className="my-3 min-w-0 max-w-full">
      {/* Heading-style title — Notion shows the embedded DB's name as a
          page heading, not as a card chrome with an icon. Link to the
          full database page on click. */}
      <Link
        href={`/workspace/${databaseId}`}
        className="block text-xl font-bold hover:underline mb-2"
        onClick={(e) => e.stopPropagation()}
      >
        {page?.title || "Untitled Database"}
      </Link>

      {/* Default embed path — full DatabaseViewWithFilters component
          gives the user the same toolbar as the full DB page: view
          tabs, filter button, sort, search, expand, settings, "New"
          row button. Notion-parity. Linked-view callers (passing
          viewTypeOverride / titleFilter) keep the simpler
          DatabaseViewContent path below since their parent owns the
          view/filter state externally. */}
      <div>
        {/* Loading: skeleton first; after the slow threshold (or a failed
            cold read) swap to a Retry notice so it's never stuck forever. */}
        {isBodyLoading && !slowLoad && !loadError && <DatabaseEmbedSkeleton />}
        {(loadError || (isBodyLoading && slowLoad)) && (
          <DatabaseEmbedSlowNotice
            onRetry={() => {
              setLoadError(false);
              setSlowLoad(false);
              setLoading(true);
              setViewsLoaded(false);
              setReloadKey((k) => k + 1);
            }}
          />
        )}
        {!isBodyLoading &&
          !loadError &&
          !viewTypeOverride &&
          !titleFilter &&
          DatabaseTableView && (
            <DatabaseViewWithFilters
              databaseId={databaseId}
              properties={properties}
              rows={rows}
              values={values}
              views={views}
              activeViewId={activeViewId}
              onViewChange={setActiveViewId}
              people={people}
              orgSlug={orgSlug}
              orgId={orgId}
              templates={templates as DatabaseTemplate[]}
            />
          )}
        {!isBodyLoading &&
          !loadError &&
          (viewTypeOverride || titleFilter) &&
          effectiveView &&
          DatabaseTableView && (
            <DatabaseViewContent
              databaseId={databaseId}
              properties={properties}
              rows={filteredRows}
              values={values}
              activeView={effectiveView}
              people={people}
              orgSlug={orgSlug}
            />
          )}
        {!isBodyLoading &&
          !loadError &&
          !effectiveView &&
          !viewTypeOverride &&
          !titleFilter &&
          properties.length > 0 &&
          views.length === 0 &&
          DatabaseTableView && (
            <DatabaseTableView
              databaseId={databaseId}
              properties={properties}
              rows={filteredRows}
              values={values}
              people={people}
              orgSlug={orgSlug}
            />
          )}
      </div>
    </div>
  );
});

// Kanban-shaped skeleton used while view modules or row data are still
// in flight. Three column-shaped placeholders with a few card-shaped
// strips inside — gives the user a clear "this is loading" signal
// without the harsh "Loading database..." card the old chrome had.
function DatabaseEmbedSkeleton() {
  return (
    <div className="flex gap-3 py-2" aria-busy="true" aria-live="polite">
      {[0, 1, 2].map((col) => (
        <div key={col} className="flex-1 min-w-[200px] space-y-2">
          <div className="h-5 w-24 rounded bg-muted/50 animate-pulse" />
          {[0, 1, 2].map((card) => (
            <div
              key={card}
              className="h-9 rounded-md bg-muted/30 animate-pulse"
            />
          ))}
        </div>
      ))}
    </div>
  );
}

// Shown when the embed has been loading past the slow threshold or a cold
// read came back empty. Replaces the indefinite skeleton with an honest
// status + one-click Retry (the serverless function is almost always warm
// by the time the user clicks, so recovery is near-instant).
function DatabaseEmbedSlowNotice({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="status"
      data-testid="db-embed-slow-notice"
      className="flex items-center gap-3 rounded-md border border-border/50 bg-muted/20 px-3 py-2.5 text-sm text-muted-foreground"
    >
      <span>Taking longer than usual to load this database…</span>
      <button
        type="button"
        data-testid="db-embed-retry"
        onClick={onRetry}
        className="ml-auto inline-flex items-center rounded-md border border-border/60 bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted/60"
      >
        Retry
      </button>
    </div>
  );
}

function DatabaseViewContent({
  databaseId,
  properties,
  rows,
  values,
  activeView,
  people,
  orgSlug,
}: {
  databaseId: string;
  properties: DatabaseProperty[];
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
  activeView: DatabaseView;
  people?: SimplePerson[];
  orgSlug: string;
}) {
  switch (activeView.type) {
    case "table":
      return DatabaseTableView ? (
        <DatabaseTableView
          databaseId={databaseId}
          properties={properties}
          rows={rows}
          values={values}
          people={people}
          orgSlug={orgSlug}
        />
      ) : null;
    case "board":
      return DatabaseBoardView ? (
        <DatabaseBoardView
          databaseId={databaseId}
          properties={properties}
          rows={rows}
          values={values}
          view={activeView}
          people={people}
          orgSlug={orgSlug}
        />
      ) : null;
    case "calendar":
      return DatabaseCalendarView ? (
        <DatabaseCalendarView
          properties={properties}
          rows={rows}
          values={values}
          view={activeView}
          orgSlug={orgSlug}
          databaseId={databaseId}
        />
      ) : null;
    default:
      return null;
  }
}

// The BlockNote block spec
export const DatabaseEmbed = createReactBlockSpec(
  {
    type: "databaseEmbed" as const,
    propSchema: {
      databaseId: { default: "" },
    },
    content: "none",
  },
  {
    // The embed renders inside a ProseMirror node view. By default a
    // `content: "none"` block is a selectable atom, so clicking inside it can
    // make ProseMirror set a NodeSelection on the block (the editor jumps to it
    // and the page scrolls). Marking the node non-selectable keeps clicks on the
    // interactive table from selecting the embed. The actual "menu won't open /
    // table reloads" bug is fixed by making the in-table menus/dialogs
    // focus-safe (see EmbedSafeMenu + `modal={false}` dialogs in
    // database-table-view.tsx); this is a defensive complement to that.
    meta: { selectable: false },
    render: (props) => {
      const dbId = props.block.props.databaseId;
      return (
        <div
          contentEditable={false}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="min-w-0 max-w-full"
        >
          <DatabaseEmbedRenderer databaseId={dbId} />
        </div>
      );
    },
  },
);
