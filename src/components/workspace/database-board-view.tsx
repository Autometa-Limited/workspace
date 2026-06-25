"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { formatDateStart } from "@/lib/utils/date-property";
import { useRouter } from "next/navigation";
import type {
  WorkspacePage,
  DatabaseProperty,
  DatabaseView,
} from "@/lib/actions/workspace";
import {
  createDatabaseRow,
  createDatabaseRowFromTemplate,
  updateRowValue,
  applySubpageTemplates,
  updateDatabaseProperty,
  updatePageTitle,
  archivePage,
} from "@/lib/actions/workspace";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import type { DatabaseTemplate } from "@/lib/actions/workspace";
import { TemplatePicker } from "./template-picker";
import { notifyDbMutated } from "./db-events";
import { OptionsGuide } from "./options-guide";
import type { SimplePerson } from "@/lib/types/people";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
// Card/CardContent still used in DragOverlay below
import { cn } from "@/lib/utils";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { DotsThree } from "@phosphor-icons/react/dist/csr/DotsThree";
import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { EmbedSafeMenu, EmbedSafeMenuItem } from "./embed-safe-menu";
import {
  parsePropertyOptions,
  parseStatusGroups,
  STATUS_GROUP_LABELS,
  getStatusBadgeColor,
  getCardTintColor,
  getColumnDotColor,
  isAutoPropertyType,
  resolveAutoPropertyValue,
  type AutoPropertyType,
} from "./property-utils";
import { RenderStoredIcon } from "./render-stored-icon";
import { workspacePageHref } from "@/lib/utils/page-slug";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  rectIntersection,
  useDraggable,
  useDroppable,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core";

// Notion's Board column color picker — opens from the ⋯ menu on each
// column header and writes back to the underlying select/status option's
// `color` field in database_properties.options. Also re-colors the cards
// of that column (they inherit the column color via getCardTintColor).
const COLUMN_COLORS: { value: string; label: string }[] = [
  { value: "default", label: "Default" },
  { value: "gray", label: "Gray" },
  { value: "brown", label: "Brown" },
  { value: "orange", label: "Orange" },
  { value: "yellow", label: "Yellow" },
  { value: "green", label: "Green" },
  { value: "blue", label: "Blue" },
  { value: "purple", label: "Purple" },
  { value: "pink", label: "Pink" },
  { value: "red", label: "Red" },
];

function ColumnColorMenu({
  columnLabel,
  currentColor,
  property,
  onChanged,
}: {
  columnLabel: string;
  currentColor: string;
  property: DatabaseProperty;
  onChanged: (newColor: string) => void;
}) {
  const [isPending, startTransition] = useTransition();

  const setColor = (color: string) => {
    // Fire the optimistic update first so the UI flips colors now, then
    // the DB write runs inside the transition. If the write fails, the
    // next router.refresh() will reconcile the optimistic override back
    // to the server state. (EmbedSafeMenuItem closes the menu itself.)
    onChanged(color);
    startTransition(async () => {
      const raw = (property.options || {}) as Record<string, unknown>;
      const existing = parsePropertyOptions(property);
      const next = existing.map((o) =>
        o.label === columnLabel ? { ...o, color } : o,
      );
      if (!next.some((o) => o.label === columnLabel)) {
        next.push({ label: columnLabel, color });
      }
      const nextOptions: Record<string, unknown> = {
        ...raw,
        options: next.map((o) => ({ label: o.label, color: o.color })),
      };
      // Drop the legacy { values, colors } shape if present — the
      // array-of-objects form is the source of truth going forward.
      delete nextOptions.values;
      delete nextOptions.colors;
      await updateDatabaseProperty(property.id, { options: nextOptions });
    });
  };

  return (
    // EmbedSafeMenu (not Radix Popover): a Popover auto-focuses its content on
    // open, which inside the inline-DB embed blurs the editor and remounts the
    // node view — the colour menu would never open. This click-based menu keeps
    // editor focus, so it works on the full page AND in an embed.
    <EmbedSafeMenu
      align="end"
      contentClassName="w-48"
      trigger={
        <button
          className="h-6 w-6 flex items-center justify-center text-muted-foreground/50 hover:text-foreground hover:bg-muted/80 rounded transition-colors"
          disabled={isPending}
          title="Column options"
        >
          <DotsThree className="h-4 w-4" weight="bold" />
        </button>
      }
    >
      <div className="px-2 py-1 text-[11px] font-medium text-muted-foreground/70 uppercase tracking-wide">
        Colors
      </div>
      {COLUMN_COLORS.map((c) => (
        <EmbedSafeMenuItem
          key={c.value}
          onSelect={() => setColor(c.value)}
          disabled={isPending}
          className="gap-2"
        >
          <span
            className={cn(
              "h-3.5 w-3.5 rounded border",
              getColumnDotColor(c.value),
              c.value === "default" && "border-border",
            )}
          />
          <span className="flex-1">{c.label}</span>
          {c.value === currentColor && (
            <Check className="h-3.5 w-3.5 text-muted-foreground" />
          )}
        </EmbedSafeMenuItem>
      ))}
    </EmbedSafeMenu>
  );
}

interface DatabaseBoardViewProps {
  databaseId: string;
  properties: DatabaseProperty[];
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
  view: DatabaseView;
  people?: SimplePerson[];
  orgSlug: string;
  templates?: DatabaseTemplate[];
}

function CardPropertyValue({
  property,
  value,
  people,
  row,
}: {
  property: DatabaseProperty;
  value: unknown;
  people?: SimplePerson[];
  row?: WorkspacePage;
}) {
  // Auto types resolve from row metadata, not from row_values value.
  if (isAutoPropertyType(property.type)) {
    if (!row) return null;
    const v = resolveAutoPropertyValue(property.type as AutoPropertyType, row);
    if (v === null) return null;
    if (
      property.type === "created_time" ||
      property.type === "last_edited_time"
    ) {
      const d = new Date(v);
      return (
        <span className="text-xs text-muted-foreground tabular-nums">
          {d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}
        </span>
      );
    }
    const name = people?.find((p) => p.id === v)?.name;
    return name ? (
      <span className="text-xs text-muted-foreground truncate max-w-[120px]">
        {name}
      </span>
    ) : null;
  }

  if (value === null || value === undefined || value === "") return null;

  switch (property.type) {
    case "select":
    case "status": {
      const str = String(value);
      const opts = parsePropertyOptions(property);
      const option = opts.find((o) => o.label === str);
      return (
        <Badge
          variant="outline"
          className={cn(
            "text-xs font-normal rounded-full px-2 py-0",
            getStatusBadgeColor(option?.color || "default"),
          )}
        >
          {str}
        </Badge>
      );
    }
    case "multi_select": {
      const items: string[] = Array.isArray(value)
        ? value.map(String)
        : String(value)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
      if (items.length === 0) return null;
      const opts = parsePropertyOptions(property);
      return (
        <div className="flex flex-wrap gap-1">
          {items.slice(0, 2).map((label) => {
            const opt = opts.find((o) => o.label === label);
            return (
              <Badge
                key={label}
                variant="outline"
                className={cn(
                  "text-xs font-normal rounded-full px-2 py-0",
                  getStatusBadgeColor(opt?.color || "default"),
                )}
              >
                {label}
              </Badge>
            );
          })}
          {items.length > 2 && (
            <span className="text-xs text-muted-foreground">
              +{items.length - 2}
            </span>
          )}
        </div>
      );
    }
    case "person": {
      const ids = Array.isArray(value) ? (value as string[]) : [String(value)];
      const names = ids
        .map((id) => people?.find((p) => p.id === id)?.name)
        .filter(Boolean)
        .slice(0, 2);
      if (names.length === 0) return null;
      return (
        <span className="text-xs text-muted-foreground">
          {names.join(", ")}
        </span>
      );
    }
    case "date": {
      const display = formatDateStart(value);
      if (!display) return null;
      return (
        <span className="text-xs text-muted-foreground tabular-nums">
          {display}
        </span>
      );
    }
    case "url": {
      const urlStr = String(value);
      return (
        <span className="text-xs text-primary truncate max-w-[120px]">
          {urlStr.replace(/^https?:\/\//, "")}
        </span>
      );
    }
    case "checkbox": {
      const checked = value === true || value === "true" || value === 1;
      if (!checked) return null;
      return (
        <span
          className="inline-flex items-center justify-center w-3.5 h-3.5 rounded border bg-primary border-primary text-primary-foreground"
          aria-checked="true"
          role="checkbox"
        >
          <svg
            viewBox="0 0 16 16"
            className="w-2.5 h-2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
          >
            <path
              d="M3 8.5L6.5 12L13 4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      );
    }
    case "email":
    case "phone": {
      const str = String(value);
      if (!str) return null;
      return (
        <span className="text-xs text-muted-foreground truncate max-w-[140px]">
          {str}
        </span>
      );
    }
    default: {
      const str = String(value);
      if (!str) return null;
      return (
        <span className="text-xs text-muted-foreground truncate max-w-[120px]">
          {str}
        </span>
      );
    }
  }
}

function DraggableCard({
  row,
  rowValues,
  cardProperties,
  people,
  orgSlug,
  columnColor,
  quickEdit = false,
  onQuickEditDone,
  onDelete,
}: {
  row: WorkspacePage;
  rowValues: Record<string, unknown>;
  cardProperties: DatabaseProperty[];
  people?: SimplePerson[];
  orgSlug: string;
  columnColor: string;
  quickEdit?: boolean;
  onQuickEditDone?: () => void;
  onDelete: (rowId: string) => void;
}) {
  const router = useRouter();
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id: row.id });

  const style = {
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
    opacity: isDragging ? 0.3 : 1,
  };

  const visibleProps = cardProperties
    .filter((p) => {
      const val = rowValues[p.id];
      return (
        val !== null &&
        val !== undefined &&
        val !== "" &&
        !(Array.isArray(val) && val.length === 0)
      );
    })
    .slice(0, 3);

  // Inline title editor used when this card is the just-created one.
  // Local draft state so the input is controlled; commit to updatePageTitle
  // on blur or Enter, then tell the parent we're done (clears quickEdit).
  const [draft, setDraft] = useState(row.title || "");
  const commitTitle = async () => {
    const next = draft.trim() || "Untitled";
    if (next !== row.title) {
      await updatePageTitle(row.id, next);
      router.refresh();
    }
    onQuickEditDone?.();
  };

  // Card "…" menu — a plain inline menu, NOT a Radix DropdownMenu.
  //
  // Radix portals its content to <body> and focuses it on open; inside the
  // page's BlockNote editor that focus made the browser scroll the page to
  // the embed top ("jump to the top of the pipeline"), which moved the menu
  // mid-click so Delete landed on the editor and nothing deleted. A simple
  // absolutely-positioned menu rendered in place — with the trigger using
  // onMouseDown preventDefault so focus never leaves the editor — has no
  // portal and no focus-steal, so there is nothing to scroll to.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onDocPointer = (e: PointerEvent) => {
      if (!menuWrapRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onDocPointer, true);
    return () => document.removeEventListener("pointerdown", onDocPointer, true);
  }, [menuOpen]);

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <div
        className={cn(
          "group/card relative rounded-md border border-border/40 px-2.5 py-2 cursor-grab active:cursor-grabbing transition-colors hover:border-border/60 shadow-[0_1px_2px_rgba(0,0,0,0.04)]",
          getCardTintColor(columnColor),
          isDragging && "shadow-lg ring-2 ring-primary/20 opacity-30",
        )}
        onClick={(e) => {
          // Don't navigate while inline-editing the title.
          if (quickEdit) {
            e.stopPropagation();
            return;
          }
          if (!isDragging) {
            router.push(workspacePageHref(orgSlug, row));
          }
        }}
      >
        {/* Card options menu — always visible at the right edge so the
            affordance is discoverable (brightens on hover). dnd-kit pointer
            listeners blocked here so clicking the button doesn't drag. */}
        <div
          ref={menuWrapRef}
          className="absolute top-1.5 right-1.5"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label="Card options"
            className="h-6 w-6 flex items-center justify-center rounded text-muted-foreground/50 hover:text-foreground hover:bg-muted/80 transition-colors"
            // preventDefault keeps focus in the editor → no focus-reveal scroll.
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((o) => !o);
            }}
          >
            <DotsThree className="h-4 w-4" weight="bold" />
          </button>
          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-7 z-50 w-40 rounded-md border border-border bg-popover p-1 shadow-md"
            >
              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm text-destructive hover:bg-muted/70 transition-colors"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  // Soft delete → sent to Trash. Parent owns the
                  // optimistic-hide + archivePage + reconcile cycle so
                  // the card disappears the same tick the click registers.
                  onDelete(row.id);
                }}
              >
                <Trash className="h-4 w-4 mr-2" />
                Delete
              </button>
            </div>
          )}
        </div>

        {/* Title */}
        <div className="flex items-center gap-2 pr-6">
          {row.icon ? (
            <span className="text-sm leading-none shrink-0 inline-flex items-center">
              <RenderStoredIcon value={row.icon} size={16} />
            </span>
          ) : (
            <FileText
              weight="regular"
              className="h-4 w-4 opacity-70 shrink-0"
            />
          )}
          {quickEdit ? (
            <input
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  (e.currentTarget as HTMLInputElement).blur();
                } else if (e.key === "Escape") {
                  setDraft(row.title || "");
                  onQuickEditDone?.();
                }
              }}
              onClick={(e) => e.stopPropagation()}
              // dnd-kit grabs pointer events on the outer wrapper; stop
              // the listeners from firing while the input is focused so
              // the user can select text / place a caret normally.
              onPointerDown={(e) => e.stopPropagation()}
              className="text-sm font-normal leading-snug w-full bg-transparent outline-none border-none p-0"
              placeholder="New Page"
            />
          ) : (
            <p className="text-sm font-normal leading-snug truncate">
              {row.title || "Untitled"}
            </p>
          )}
        </div>

        {/* Property values intentionally hidden on board cards — the
            full property set is visible once the ticket is opened, so
            the card itself stays title-only (matches Notion minimal
            card density). */}
      </div>
    </div>
  );
}

function DroppableColumn({
  columnLabel,
  children,
  isOver,
}: {
  columnLabel: string;
  children: React.ReactNode;
  isOver?: boolean;
}) {
  const { setNodeRef, isOver: dropIsOver } = useDroppable({
    id: `column:${columnLabel}`,
  });
  const highlighted = isOver ?? dropIsOver;

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex flex-col gap-2 flex-1 overflow-y-auto pr-1 rounded-md transition-colors min-h-[100px] p-1",
        highlighted && "bg-primary/5 ring-1 ring-primary/20",
      )}
    >
      {children}
    </div>
  );
}

export function DatabaseBoardView({
  databaseId,
  properties,
  rows,
  values: initialValues,
  view,
  people,
  orgSlug,
  templates = [],
}: DatabaseBoardViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overColumnId, setOverColumnId] = useState<string | null>(null);
  // Optimistic values: track moved rows locally
  const [optimisticMoves, setOptimisticMoves] = useState<
    Record<string, string>
  >({});
  // Optimistic delete: same shape as database-table-view's
  // locallyDeletedIds. Without this the kanban card sat dimmed by the
  // pending transition for the full archivePage roundtrip + revalidation
  // (~500-1000ms) before disappearing — read by users as "delete didn't
  // do anything". 50a6b0a shipped this for the table view but the board
  // was missed; same gap, same fix.
  const [locallyDeletedIds, setLocallyDeletedIds] = useState<Set<string>>(
    new Set(),
  );
  const handleCardDelete = useCallback(
    (rowId: string) => {
      setLocallyDeletedIds((prev) => {
        const next = new Set(prev);
        next.add(rowId);
        return next;
      });
      void (async () => {
        const ok = await archivePage(rowId);
        if (ok) {
          router.refresh();
        } else {
          setLocallyDeletedIds((prev) => {
            const next = new Set(prev);
            next.delete(rowId);
            return next;
          });
        }
      })();
    },
    [router],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
  );

  // Group-by resolution:
  //   null  → user explicitly chose "No grouping" — render one All column
  //   string → use that property
  //   undefined (not set) → fall back to first groupable property
  const config = view.config as Record<string, unknown>;
  const rawGroupBy =
    config.groupBy !== undefined ? config.groupBy : config.group_by;
  const ungrouped = rawGroupBy === null;
  const groupByPropName =
    typeof rawGroupBy === "string" && rawGroupBy ? rawGroupBy : "";
  const groupByProp = ungrouped
    ? undefined
    : groupByPropName
      ? properties.find((p) => p.name === groupByPropName)
      : // Prefer a select/status that already has options…
        properties.find(
          (p) =>
            (p.type === "select" || p.type === "status") &&
            parsePropertyOptions(p).length > 0,
        ) ??
        // …else fall back to an option-LESS select/status so the board still
        // groups by it (showing the "add options" guide + an empty column)
        // instead of a bare "No group-by configured" message. Cheap: one more
        // .find over the small properties array, only when the first misses.
        properties.find((p) => p.type === "select" || p.type === "status");
  const hiddenColumns = new Set((config.hiddenColumns as string[]) || []);

  // NOTE: navigation kept OUTSIDE startTransition so loading.tsx renders
  // immediately. Inside a transition, Next.js holds the old UI until SSR
  // completes — feels like a hang.
  // Notion-style inline create: when the user clicks "+ New page" in
  // the footer we don't navigate to the new row — we keep them on the
  // board and focus the new card's title for immediate rename. The
  // `quickEditRowId` state marks which card should render its title
  // as an editable input.
  const [quickEditRowId, setQuickEditRowId] = useState<string | null>(null);

  const handleAddRowBlank = (
    columnLabel: string,
    options: { inline?: boolean } = {},
  ) => {
    const initVals: { propertyId: string; value: unknown }[] = [];
    if (groupByProp && columnLabel !== "No Value") {
      initVals.push({ propertyId: groupByProp.id, value: columnLabel });
    }
    // Pre-allocate the row id so we can navigate or focus the inline
    // rename input the same tick the user clicks "+ New page". Server
    // insert runs in parallel (then applySubpageTemplates as a follow-
    // up). Without this the column showed a "+ New page" press that
    // did nothing for ~200ms-2s before either navigating away or
    // surfacing the inline editor — read as a frozen UI by users.
    const newId = crypto.randomUUID();
    if (options.inline) {
      // Inline mode stays on the board; expand this column's visible
      // budget first so the optimistic card lands above the "Load
      // more" cutoff once the server response triggers refresh.
      setQuickEditRowId(newId);
      setVisibleCounts((prev) => ({
        ...prev,
        [columnLabel]: Number.MAX_SAFE_INTEGER,
      }));
    } else {
      router.push(workspacePageHref(orgSlug, { id: newId, title: "Untitled" }));
    }
    void (async () => {
      const row = await createDatabaseRow(
        databaseId,
        "Untitled",
        initVals,
        newId,
      );
      if (!row) return;
      if (groupByProp && columnLabel !== "No Value") {
        await applySubpageTemplates(
          row.id,
          databaseId,
          groupByProp.id,
          columnLabel,
        );
      }
      if (options.inline) router.refresh();
    })();
  };

  const handleAddRowFromTemplate = (
    columnLabel: string,
    templateId: string,
  ) => {
    const initVals: { propertyId: string; value: unknown }[] = [];
    if (groupByProp && columnLabel !== "No Value") {
      initVals.push({ propertyId: groupByProp.id, value: columnLabel });
    }
    const newId = crypto.randomUUID();
    router.push(workspacePageHref(orgSlug, { id: newId, title: "Untitled" }));
    void (async () => {
      const row = await createDatabaseRowFromTemplate(
        databaseId,
        templateId,
        "Untitled",
        initVals,
        newId,
      );
      if (!row) return;
      if (groupByProp && columnLabel !== "No Value") {
        await applySubpageTemplates(
          row.id,
          databaseId,
          groupByProp.id,
          columnLabel,
        );
      }
    })();
  };

  // "+ New page" button (column footer + inline) honours the database's
  // default template when one is configured — matches the table view's
  // "+ New page" behaviour and Notion's: a single click on the footer
  // creates a row from the default. Blank-only insert is reachable via
  // the column-header "+" picker for explicit override.
  const defaultTemplate = templates.find((t) => t.is_default);
  const handleAddRowDefault = (
    columnLabel: string,
    options: { inline?: boolean } = {},
  ) => {
    if (defaultTemplate) {
      // handleAddRowFromTemplate stays-on-board if no inline flag is
      // passed — kanban footer wants inline true so the new card
      // shows on the board with title focused, not navigated away.
      // Reuse handleAddRowBlank's optimistic-id + inline focus path
      // by inlining the from-template variant of it.
      const initVals: { propertyId: string; value: unknown }[] = [];
      if (groupByProp && columnLabel !== "No Value") {
        initVals.push({ propertyId: groupByProp.id, value: columnLabel });
      }
      const newId = crypto.randomUUID();
      if (options.inline) {
        setQuickEditRowId(newId);
        setVisibleCounts((prev) => ({
          ...prev,
          [columnLabel]: Number.MAX_SAFE_INTEGER,
        }));
      } else {
        router.push(
          workspacePageHref(orgSlug, { id: newId, title: "Untitled" }),
        );
      }
      void (async () => {
        const row = await createDatabaseRowFromTemplate(
          databaseId,
          defaultTemplate.id,
          "Untitled",
          initVals,
          newId,
        );
        if (!row) return;
        if (groupByProp && columnLabel !== "No Value") {
          await applySubpageTemplates(
            row.id,
            databaseId,
            groupByProp.id,
            columnLabel,
          );
        }
        if (options.inline) router.refresh();
      })();
    } else {
      handleAddRowBlank(columnLabel, options);
    }
  };

  // Optimistic color overrides — set immediately on color picker click so
  // the badge + card tints change without waiting for router.refresh().
  // Cleared when fresh props come in from the server.
  const [optimisticColors, setOptimisticColors] = useState<
    Record<string, string>
  >({});

  // Per-column pagination — render at most INITIAL_VISIBLE cards per column
  // on first paint, then grow that budget by LOAD_MORE_STEP each time the
  // user clicks "Load more". Speeds up initial paint on dense boards
  // without touching the underlying row data.
  const INITIAL_VISIBLE = 14;
  const LOAD_MORE_STEP = 14;
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>(
    {},
  );
  const getVisibleCount = (label: string) =>
    visibleCounts[label] ?? INITIAL_VISIBLE;
  const loadMore = (label: string) =>
    setVisibleCounts((prev) => ({
      ...prev,
      [label]: (prev[label] ?? INITIAL_VISIBLE) + LOAD_MORE_STEP,
    }));

  // Parse options for group-by property, then overlay optimistic colors.
  const groupOptions = useMemo(() => {
    if (!groupByProp) return [];
    const parsed = parsePropertyOptions(groupByProp);
    if (Object.keys(optimisticColors).length === 0) return parsed;
    return parsed.map((o) =>
      optimisticColors[o.label]
        ? { ...o, color: optimisticColors[o.label] }
        : o,
    );
  }, [groupByProp, optimisticColors]);

  // Merge initial values with optimistic moves
  const values = useMemo(() => {
    if (Object.keys(optimisticMoves).length === 0) return initialValues;
    const merged = { ...initialValues };
    for (const [rowId, newColumn] of Object.entries(optimisticMoves)) {
      if (groupByProp) {
        merged[rowId] = {
          ...(merged[rowId] || {}),
          [groupByProp.id]: newColumn === "No Value" ? null : newColumn,
        };
      }
    }
    return merged;
  }, [initialValues, optimisticMoves, groupByProp]);

  // Build a lookup to resolve stored values (could be IDs or labels) to option labels
  const valueToLabel = useMemo(() => {
    const map: Record<string, string> = {};
    for (const opt of groupOptions) {
      map[opt.label] = opt.label;
      if (opt.id) map[opt.id] = opt.label;
    }
    return map;
  }, [groupOptions]);

  // Group rows by the property value
  const columns = useMemo(() => {
    // Strip optimistically-deleted rows BEFORE grouping so the card
    // disappears the same tick the user clicks Delete; if archivePage
    // fails we un-hide via setLocallyDeletedIds and the row pops back.
    const visibleRows =
      locallyDeletedIds.size === 0
        ? rows
        : rows.filter((r) => !locallyDeletedIds.has(r.id));

    // Ungrouped: single "All items" column holding every row — board layout
    // but behaves like a flat kanban (Notion doesn't offer this, but the
    // user asked for it as a way to view without grouping).
    if (ungrouped) {
      return [{ label: "All items", color: "default", items: visibleRows }];
    }

    if (!groupByProp) return [];

    const grouped: Record<string, WorkspacePage[]> = {};
    for (const opt of groupOptions) {
      grouped[opt.label] = [];
    }
    grouped["No Value"] = [];

    for (const row of visibleRows) {
      const rowVals = values[row.id] || {};
      const val = rowVals[groupByProp.id];
      const raw = val ? String(val) : "No Value";
      // Resolve UUID/ID values to their label; unknown values go to "No Value"
      const resolved = raw === "No Value" ? raw : valueToLabel[raw] || null;
      const key = resolved || "No Value";
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(row);
    }

    return Object.entries(grouped)
      .filter(
        ([label, items]) =>
          !hiddenColumns.has(label) &&
          (items.length > 0 || groupOptions.some((o) => o.label === label)),
      )
      .map(([label, items]) => ({
        label,
        color: groupOptions.find((o) => o.label === label)?.color || "default",
        items,
      }));
  }, [
    ungrouped,
    groupByProp,
    groupOptions,
    rows,
    locallyDeletedIds,
    values,
    valueToLabel,
    hiddenColumns,
  ]);

  // Notion-style status groups (To-do / In progress / Complete /
  // any custom). When the group-by property is a `status` AND its
  // options.groups is configured, we render columns inside lanes
  // labelled by the group. Falls back to flat columns when the
  // property has no groups (every status DB in our workspace
  // currently — the import lost groups info).
  const statusGroups = useMemo(() => {
    if (!groupByProp) return null;
    if (groupByProp.type !== "status") return null;
    return parseStatusGroups(groupByProp);
  }, [groupByProp]);

  const lanes = useMemo(() => {
    if (!statusGroups) return null;
    // Build a label → column map for fast lookup. "No Value" stays
    // outside the named lanes (matches Notion: ungrouped statuses sit
    // in their own catch-all lane).
    const columnByLabel = new Map(columns.map((c) => [c.label, c]));
    const placed = new Set<string>();
    const buildLane = (
      key: string,
      title: string,
      labelList: string[],
    ) => {
      const cols = labelList
        .map((label) => {
          const col = columnByLabel.get(label);
          if (col) placed.add(label);
          return col;
        })
        .filter(
          (c): c is { label: string; color: string; items: WorkspacePage[] } =>
            !!c,
        );
      return { key, title, columns: cols };
    };
    const result: Array<{
      key: string;
      title: string;
      columns: typeof columns;
    }> = [];
    if (statusGroups.to_do.length > 0) {
      result.push(buildLane("to_do", STATUS_GROUP_LABELS.to_do, statusGroups.to_do));
    }
    if (statusGroups.in_progress.length > 0) {
      result.push(
        buildLane(
          "in_progress",
          STATUS_GROUP_LABELS.in_progress,
          statusGroups.in_progress,
        ),
      );
    }
    if (statusGroups.complete.length > 0) {
      result.push(
        buildLane("complete", STATUS_GROUP_LABELS.complete, statusGroups.complete),
      );
    }
    if (statusGroups.custom) {
      for (const g of statusGroups.custom) {
        if (g.labels.length > 0) {
          result.push(buildLane(`custom:${g.name}`, g.name, g.labels));
        }
      }
    }
    // Catch-all lane for any column whose label isn't in any group
    // (the No Value column always lands here too).
    const ungroupedCols = columns.filter((c) => !placed.has(c.label));
    if (ungroupedCols.length > 0) {
      result.push({ key: "__other", title: "Other", columns: ungroupedCols });
    }
    return result;
  }, [statusGroups, columns]);

  // Get extra properties to show on cards
  const cardProperties = useMemo(() => {
    return properties.filter(
      (p) =>
        p.id !== groupByProp?.id &&
        p.type !== "title" &&
        (p.type === "status" ||
          p.type === "person" ||
          p.type === "text" ||
          p.type === "select"),
    );
  }, [properties, groupByProp]);

  // Column label set for lookup (prefixed with "column:")
  const columnIdToLabel = useCallback((id: string): string | null => {
    if (id.startsWith("column:")) return id.slice(7);
    return null;
  }, []);

  const getRowColumn = useCallback(
    (rowId: string): string => {
      const rowVals = values[rowId] || {};
      const val = groupByProp ? rowVals[groupByProp.id] : undefined;
      if (!val) return "No Value";
      const raw = String(val);
      return valueToLabel[raw] || "No Value";
    },
    [values, groupByProp, valueToLabel],
  );

  const activeRow = activeId ? rows.find((r) => r.id === activeId) : null;

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { over } = event;
    if (!over) {
      setOverColumnId(null);
      return;
    }
    const colLabel = columnIdToLabel(String(over.id));
    setOverColumnId(colLabel);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    setOverColumnId(null);
    const { active, over } = event;
    if (!over || !groupByProp) return;

    const rowId = String(active.id);
    const overId = String(over.id);

    // Only accept drops on columns (prefixed with "column:")
    const targetColumn = columnIdToLabel(overId);
    if (!targetColumn) return;

    const currentColumn = getRowColumn(rowId);
    if (currentColumn === targetColumn) return;

    // Optimistic update: move card immediately in UI
    setOptimisticMoves((prev) => ({ ...prev, [rowId]: targetColumn }));

    // Persist to server
    const newValue = targetColumn === "No Value" ? null : targetColumn;
    startTransition(async () => {
      await updateRowValue(rowId, groupByProp.id, newValue);
      // Auto-create subpages from templates if configured
      if (targetColumn !== "No Value") {
        await applySubpageTemplates(
          rowId,
          databaseId,
          groupByProp.id,
          targetColumn,
        );
      }
      // When this board is an inline/linked embed it holds its own client copy
      // of the rows and does NOT update on router.refresh() — without this the
      // dragged card snapped back to its old column after ~1s. Tell any embed of
      // this database (same tab) to refetch so the move sticks.
      notifyDbMutated(databaseId);
      // Refresh first, then clear optimistic state so card never snaps back
      router.refresh();
      // Small delay to let refresh data arrive before clearing optimistic state
      setTimeout(() => {
        setOptimisticMoves((prev) => {
          const next = { ...prev };
          delete next[rowId];
          return next;
        });
      }, 1000);
    });
  };

  const handleDragCancel = () => {
    setActiveId(null);
    setOverColumnId(null);
  };

  // "+ New group" — adds a new select/status option which immediately
  // creates a new column. Writes back to the property options array.
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");

  const handleAddGroup = () => {
    const label = newGroupName.trim();
    if (!label || !groupByProp) return;
    setShowNewGroup(false);
    setNewGroupName("");
    startTransition(async () => {
      const existing = parsePropertyOptions(groupByProp);
      if (existing.some((o) => o.label === label)) return; // duplicate
      const raw = (groupByProp.options || {}) as Record<string, unknown>;
      const next = [...existing, { label, color: "default" }];
      const nextOptions: Record<string, unknown> = {
        ...raw,
        options: next.map((o) => ({ label: o.label, color: o.color })),
      };
      delete nextOptions.values;
      delete nextOptions.colors;
      await updateDatabaseProperty(groupByProp.id, { options: nextOptions });
      router.refresh();
    });
  };

  if (!groupByProp) {
    return (
      <div className="p-6 text-center text-muted-foreground">
        No group-by property configured for this board view
      </div>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={rectIntersection}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      {/* Guide: a board grouped by an option-less select/status has no columns
          to show. Walk the user to adding options; it self-hides once one
          exists (groupOptions becomes non-empty). */}
      {groupByProp && groupOptions.length === 0 && (
        <OptionsGuide
          propName={groupByProp.name}
          onAddOption={() => setShowNewGroup(true)}
        />
      )}
      {/* Column render extracted so the body can run twice: once for
          flat columns (no status groups configured), once per lane
          when status groups are present. The lane wrapper adds a
          vertical bar + title above the cluster of columns it owns. */}
      {(() => {
        const renderColumn = (column: (typeof columns)[number]) => (
          <div
            key={column.label}
            className="flex flex-col min-w-[230px] sm:min-w-[260px] max-w-[230px] sm:max-w-[260px] rounded-md bg-muted/30 dark:bg-muted/10 p-2 gap-1"
          >
            {/* Column header */}
            <div className="flex items-center gap-2 mb-2 px-0.5 py-0.5">
              <Badge
                className={cn(
                  "text-xs font-semibold px-2.5 py-0.5 rounded-md border-0",
                  getStatusBadgeColor(column.color),
                )}
              >
                {column.label}
              </Badge>
              <span className="text-xs text-muted-foreground font-medium">
                {column.items.length}
              </span>
              {/* Column options menu — only meaningful for real option
                  columns, not the synthetic "No Value" bucket. */}
              {column.label !== "No Value" && (
                <ColumnColorMenu
                  columnLabel={column.label}
                  currentColor={column.color}
                  property={groupByProp}
                  onChanged={(newColor) => {
                    setOptimisticColors((prev) => ({
                      ...prev,
                      [column.label]: newColor,
                    }));
                    router.refresh();
                  }}
                />
              )}
              <TemplatePicker
                templates={templates}
                onSelectBlank={() => handleAddRowBlank(column.label)}
                onSelectTemplate={(tId) =>
                  handleAddRowFromTemplate(column.label, tId)
                }
                onNewTemplate={() => {
                  router.push(
                    `/workspace/templates?database=${databaseId}`,
                  );
                }}
                trigger={
                  <button
                    className="ml-auto h-6 w-6 flex items-center justify-center text-muted-foreground/50 hover:text-foreground hover:bg-muted/80 rounded transition-colors"
                    disabled={isPending}
                    title="New page"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                }
              />
            </div>

            {/* Droppable column — render only up to visibleCount cards.
                Dragging targets the column, not individual rows, so
                off-screen cards don't need to be mounted to accept drops. */}
            <DroppableColumn
              columnLabel={column.label}
              isOver={overColumnId === column.label}
            >
              {column.items
                .slice(0, getVisibleCount(column.label))
                .map((row) => (
                  <DraggableCard
                    key={row.id}
                    row={row}
                    rowValues={values[row.id] || {}}
                    cardProperties={cardProperties}
                    people={people}
                    orgSlug={orgSlug}
                    columnColor={column.color}
                    quickEdit={quickEditRowId === row.id}
                    onQuickEditDone={() => setQuickEditRowId(null)}
                    onDelete={handleCardDelete}
                  />
                ))}
              {column.items.length > getVisibleCount(column.label) && (
                <button
                  onClick={() => loadMore(column.label)}
                  className="flex items-center gap-1.5 w-full px-2 py-1.5 text-xs text-muted-foreground/70 hover:text-muted-foreground hover:bg-muted/40 rounded-md transition-colors"
                >
                  <span>↓</span>
                  Load more (
                  {column.items.length - getVisibleCount(column.label)})
                </button>
              )}
            </DroppableColumn>

            {/* "New page" footer — creates a row (default template if one is
                configured) and OPENS it immediately. Navigating on click is
                responsive (no "pause" while the slow insert + subpage-template
                work runs in the background) and matches a card click / the
                column "+" / Notion's "open the new page" behaviour. The
                column-header "+" button still opens the template picker for
                explicit non-default selection. */}
            <button
              disabled={isPending}
              onClick={() => handleAddRowDefault(column.label)}
              className="flex items-center gap-1.5 w-full px-2 py-2 text-sm text-muted-foreground/50 hover:text-muted-foreground hover:bg-muted/40 rounded-md transition-colors mt-1"
            >
              <Plus className="h-3.5 w-3.5" />
              New page
            </button>
          </div>
        );

        // "+ New group" sentinel rendered as the last item INSIDE the
        // kanban's single horizontal-scroll row. Previously it sat in a
        // separate `overflow-x-auto` footer below the columns, which
        // created (a) two stacked scrollbars and (b) broke dnd-kit's
        // edge auto-scroll because dnd-kit only auto-scrolls one
        // overflow ancestor. Inlining it keeps a single scroll context.
        const newGroupSentinel = !ungrouped ? (
          <div className="flex flex-col shrink-0 self-start mt-7">
            {showNewGroup ? (
              <div className="flex flex-col gap-1 min-w-[200px] rounded-lg border border-border/60 bg-muted/20 p-2">
                <input
                  autoFocus
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleAddGroup();
                    if (e.key === "Escape") {
                      setShowNewGroup(false);
                      setNewGroupName("");
                    }
                  }}
                  placeholder="Group name…"
                  className="text-sm bg-background border border-border rounded-md px-2 py-1 outline-none focus:ring-1 focus:ring-primary"
                />
                <div className="flex gap-1">
                  <button
                    onClick={handleAddGroup}
                    disabled={!newGroupName.trim() || isPending}
                    className="flex-1 text-xs py-1 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
                  >
                    Add
                  </button>
                  <button
                    onClick={() => { setShowNewGroup(false); setNewGroupName(""); }}
                    className="flex-1 text-xs py-1 rounded-md hover:bg-muted/60 transition-colors text-muted-foreground"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setShowNewGroup(true)}
                className="flex items-center gap-1.5 px-3 py-2 text-sm text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted/40 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                New group
              </button>
            )}
          </div>
        ) : null;

        // Lanes path: render each Notion-style status group as its
        // own labelled cluster. Empty groups are filtered upstream.
        if (lanes && lanes.length > 0) {
          return (
            <div className="flex gap-4 sm:gap-5 p-2 sm:p-4 overflow-x-auto w-full max-w-full scrollbar-visible">
              {lanes.map((lane) => (
                <div
                  key={lane.key}
                  className="flex flex-col gap-2 shrink-0 pr-3 sm:pr-4 border-r border-border/40 last:border-r-0"
                >
                  <div className="px-1 text-[11px] uppercase tracking-wider font-semibold text-muted-foreground/70">
                    {lane.title}
                  </div>
                  <div className="flex gap-2 sm:gap-3">
                    {lane.columns.map(renderColumn)}
                  </div>
                </div>
              ))}
              {newGroupSentinel}
            </div>
          );
        }

        // Flat path (no status groups configured): today's behaviour.
        // w-full + max-w-full force the flex container to inherit its
        // parent's width so overflow-x-auto actually engages when the
        // columns add up wider than the editor body's max-w-4xl. Without
        // these, the flex container's auto-width followed the children
        // (~3000px for 11 columns) and the scrollbar never appeared —
        // columns 4-11 sat off-screen-right of the page with no way for
        // the user to reach them.
        return (
          <div className="flex gap-2 sm:gap-3 p-2 sm:p-4 overflow-x-auto w-full max-w-full scrollbar-visible">
            {columns.map(renderColumn)}
            {newGroupSentinel}
          </div>
        );
      })()}

      {/* Drag overlay */}
      <DragOverlay>
        {activeRow ? (
          <Card className="shadow-lg border-border/60 w-[260px] rotate-2">
            <CardContent className="p-3 space-y-2">
              <div className="flex items-start gap-2">
                <FileText className="h-4 w-4 text-muted-foreground/50 shrink-0 mt-0.5" />
                <p className="text-sm font-medium leading-tight">
                  {activeRow.title}
                </p>
              </div>
            </CardContent>
          </Card>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
