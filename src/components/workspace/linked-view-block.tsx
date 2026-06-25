"use client";

import { createReactBlockSpec } from "@blocknote/react";
import { useEffect, useState, useContext } from "react";
import {
  DatabaseEmbedContext,
  DatabaseEmbedRenderer,
} from "./database-embed-block";
import { getAllWorkspacePagesFlat } from "@/lib/actions/workspace";

interface DbOption {
  id: string;
  title: string;
  icon: string | null;
}

function DatabasePicker({
  orgId,
  onPick,
}: {
  orgId: string;
  onPick: (db: DbOption) => void;
}) {
  const [databases, setDatabases] = useState<DbOption[] | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    getAllWorkspacePagesFlat(orgId).then((pages) => {
      if (cancelled) return;
      setDatabases(
        pages
          .filter((p) => p.page_type === "database")
          .map((p) => ({
            id: p.id,
            title: p.title || "Untitled",
            icon: p.icon,
          })),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  if (databases === null) {
    return (
      <div className="text-sm text-gray-400 dark:text-gray-500 italic px-3 py-2">
        Loading databases…
      </div>
    );
  }

  const filtered = query
    ? databases.filter((d) =>
        d.title.toLowerCase().includes(query.toLowerCase()),
      )
    : databases;

  return (
    <div className="flex flex-col gap-2 p-3 rounded-md border border-dashed border-gray-300 dark:border-gray-700">
      <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
        Pick a database to display:
      </div>
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search databases…"
        className="px-2 py-1 text-sm rounded border border-gray-200 dark:border-gray-700 bg-transparent"
      />
      {filtered.length === 0 ? (
        <div className="text-sm text-gray-400 dark:text-gray-500 italic px-1 py-2">
          {databases.length === 0
            ? "No databases in this workspace yet. Create one with /database first."
            : "No databases match your search."}
        </div>
      ) : (
        <div className="flex flex-col gap-0.5 max-h-64 overflow-y-auto">
          {filtered.map((db) => (
            <button
              key={db.id}
              type="button"
              onClick={() => onPick(db)}
              className="text-left text-sm px-2 py-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center gap-2"
            >
              <span>{db.icon || "🗂️"}</span>
              <span className="truncate">{db.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type LinkedViewType = "" | "table" | "board" | "calendar";

export const LinkedViewBlock = createReactBlockSpec(
  {
    type: "linkedView" as const,
    propSchema: {
      databaseId: { default: "" },
      databaseTitle: { default: "" },
      // Empty = inherit from the source's stored views (same as
      // /database inline embed). Otherwise overrides view type
      // independent of the source — the whole point of a linked view.
      viewType: { default: "" as LinkedViewType },
      // Case-insensitive title-contains filter applied client-side.
      // Persisted on the block so reloading the page keeps the
      // user's filter; that's the difference from the table view's
      // own internal filter state which resets every mount.
      titleFilter: { default: "" },
    },
    content: "none",
  },
  {
    render: (props) => {
      const editable = props.editor.isEditable;
      const { databaseId, databaseTitle, viewType, titleFilter } =
        props.block.props as {
          databaseId: string;
          databaseTitle: string;
          viewType: LinkedViewType;
          titleFilter: string;
        };
      const ctx = useContext(DatabaseEmbedContext);

      const update = (
        patch: Partial<{
          databaseId: string;
          databaseTitle: string;
          viewType: LinkedViewType;
          titleFilter: string;
        }>,
      ) => {
        props.editor.updateBlock(props.block, { props: patch } as any);
      };

      const orgId = ctx.orgId;

      // No database picked yet — show the picker (only if editable + orgId known)
      if (!databaseId) {
        if (!editable || !orgId) {
          return (
            <div
              contentEditable={false}
              className="text-sm text-gray-400 dark:text-gray-500 italic px-3 py-2 my-1 border border-dashed border-gray-200 dark:border-gray-800 rounded-md"
            >
              Linked view — no database selected
            </div>
          );
        }
        return (
          <div contentEditable={false} className="my-1">
            <DatabasePicker
              orgId={orgId}
              onPick={(db) =>
                update({ databaseId: db.id, databaseTitle: db.title })
              }
            />
          </div>
        );
      }

      const effectiveOverride: "table" | "board" | "calendar" | undefined =
        viewType === "table" || viewType === "board" || viewType === "calendar"
          ? viewType
          : undefined;

      return (
        <div
          contentEditable={false}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          // min-w-0 + max-w-full: the BlockNote node-view wrapper is a flex
          // item, which without min-w-0 grows to its content width — so a wide
          // board pushed the whole page wide instead of scrolling inside its own
          // overflow-x-auto. Constraining here lets the board scroll-x in place.
          className="my-1 min-w-0 max-w-full"
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              ↗ Linked: {databaseTitle || "database"}
            </span>
            {editable && (
              <div className="flex items-center gap-1.5">
                <select
                  value={viewType}
                  onChange={(e) =>
                    update({ viewType: e.target.value as LinkedViewType })
                  }
                  className="text-xs px-1.5 py-0.5 rounded border border-gray-200 dark:border-gray-700 bg-transparent"
                  aria-label="Linked view type"
                >
                  <option value="">Source views</option>
                  <option value="table">Table</option>
                  <option value="board">Board</option>
                  <option value="calendar">Calendar</option>
                </select>
                <input
                  type="text"
                  value={titleFilter}
                  onChange={(e) => update({ titleFilter: e.target.value })}
                  placeholder="Filter by title…"
                  className="text-xs px-1.5 py-0.5 rounded border border-gray-200 dark:border-gray-700 bg-transparent w-36"
                  aria-label="Title filter"
                />
                <button
                  type="button"
                  onClick={() =>
                    update({
                      databaseId: "",
                      databaseTitle: "",
                      viewType: "",
                      titleFilter: "",
                    })
                  }
                  className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                >
                  Change
                </button>
              </div>
            )}
          </div>
          <DatabaseEmbedRenderer
            databaseId={databaseId}
            viewTypeOverride={effectiveOverride}
            titleFilter={titleFilter}
          />
        </div>
      );
    },
  },
);
