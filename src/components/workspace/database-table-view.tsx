"use client";

import {
  useState,
  useEffect,
  useTransition,
  useMemo,
  useCallback,
  useRef,
} from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS as DndCSS } from "@dnd-kit/utilities";
import { DotsSixVertical } from "@phosphor-icons/react/dist/csr/DotsSixVertical";
import { updateDatabaseRowPosition } from "@/lib/actions/workspace";
import type { WorkspacePage, DatabaseProperty } from "@/lib/actions/workspace";
import {
  parseDateValue,
  formatDateValue,
  type DatePropertyOptions,
} from "@/lib/utils/date-property";
import {
  createDatabaseRow,
  createDatabaseRowFromTemplate,
  createDatabaseProperty,
  updateDatabaseProperty,
  deleteDatabaseProperty,
  deleteRow,
  getAvailableDatabases,
  getDatabaseProperties,
  updateRowValue,
  updateDatabaseView,
  getRelatedDatabaseRows,
  getRelatedRowTitles,
  getAllWorkspacePagesFlat,
} from "@/lib/actions/workspace";
import type { DatabaseTemplate } from "@/lib/actions/workspace";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { normalizeExternalUrl } from "@/lib/utils/external-url";
import { ROLLUP_AGGREGATIONS } from "@/lib/utils/rollup";
import { evaluateFormula } from "@/lib/utils/formula-eval";
import { TemplatePicker } from "./template-picker";
import {
  EmbedSafeMenu,
  EmbedSafeMenuItem,
  EmbedSafeMenuSeparator,
  EmbedSafeSubMenu,
  EmbedSafeSelect,
} from "./embed-safe-menu";
import { notifyDbMutated } from "./db-events";
import { OptionsGuide } from "./options-guide";
import { FileCellDisplay, FileCellEditor } from "./file-property-cell";
import type { SimplePerson } from "@/lib/types/people";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Users } from "@phosphor-icons/react/dist/csr/Users";
import { CalendarBlank as CalendarDays } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { CircleDashed as CircleDot } from "@phosphor-icons/react/dist/csr/CircleDashed";
import { TextT as Type } from "@phosphor-icons/react/dist/csr/TextT";
import { Hash } from "@phosphor-icons/react/dist/csr/Hash";
import { Link as Link2 } from "@phosphor-icons/react/dist/csr/Link";
import { Image } from "@phosphor-icons/react/dist/csr/Image";
import { List as LayoutList } from "@phosphor-icons/react/dist/csr/List";
import { MagnifyingGlass as Search } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { ArrowUpRight } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { DotsThree as MoreHorizontal } from "@phosphor-icons/react/dist/csr/DotsThree";
import { PencilSimple as Pencil } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { Trash as Trash2 } from "@phosphor-icons/react/dist/csr/Trash";
import { Calculator } from "@phosphor-icons/react/dist/csr/Calculator";
import { ArrowsDownUp as ArrowUpDown } from "@phosphor-icons/react/dist/csr/ArrowsDownUp";
import { ArrowUp } from "@phosphor-icons/react/dist/csr/ArrowUp";
import { ArrowDown } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { Funnel as Filter } from "@phosphor-icons/react/dist/csr/Funnel";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { CaretLeft as ChevronLeft } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRight as ChevronRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { CaretDown as ChevronDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CheckSquare } from "@phosphor-icons/react/dist/csr/CheckSquare";
import { Envelope } from "@phosphor-icons/react/dist/csr/Envelope";
import { Phone } from "@phosphor-icons/react/dist/csr/Phone";
import { Clock } from "@phosphor-icons/react/dist/csr/Clock";
import { UserCircle } from "@phosphor-icons/react/dist/csr/UserCircle";
import { Function as FunctionIcon } from "@phosphor-icons/react/dist/csr/Function";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  parsePropertyOptions,
  getStatusBadgeColor,
  isAutoPropertyType,
  isReadOnlyPropertyType,
  resolveAutoPropertyValue,
  type AutoPropertyType,
} from "./property-utils";

interface DatabaseTableViewProps {
  databaseId?: string;
  properties: DatabaseProperty[];
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
  people?: SimplePerson[];
  orgSlug: string;
  orgId?: string;
  relatedRowTitles?: Record<string, string>;
  templates?: DatabaseTemplate[];
  view?: { id: string; config: Record<string, unknown> } | null;
}

const PROPERTY_TYPES = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "select", label: "Select" },
  { value: "status", label: "Status" },
  { value: "multi_select", label: "Multi Select" },
  { value: "date", label: "Date" },
  { value: "person", label: "Person" },
  { value: "checkbox", label: "Checkbox" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "url", label: "URL" },
  { value: "file", label: "File" },
  { value: "relation", label: "Relation" },
  { value: "rollup", label: "Rollup" },
  { value: "created_time", label: "Created time" },
  { value: "last_edited_time", label: "Last edited time" },
  { value: "created_by", label: "Created by" },
  { value: "last_edited_by", label: "Last edited by" },
  { value: "formula", label: "Formula" },
];

function PropertyIcon({
  type,
  className,
}: {
  type: string;
  className?: string;
}) {
  switch (type) {
    case "title":
      return <Type className={className} />;
    case "person":
      return <Users className={className} />;
    case "date":
      return <CalendarDays className={className} />;
    case "select":
    case "status":
      return <CircleDot className={className} />;
    case "multi_select":
      return <LayoutList className={className} />;
    case "number":
      return <Hash className={className} />;
    case "url":
      return <ArrowUpRight className={className} />;
    case "file":
      return <Image className={className} />;
    case "relation":
      return <Link2 className={className} />;
    case "rollup":
      return <Calculator className={className} />;
    case "checkbox":
      return <CheckSquare className={className} />;
    case "email":
      return <Envelope className={className} />;
    case "phone":
      return <Phone className={className} />;
    case "created_time":
    case "last_edited_time":
      return <Clock className={className} />;
    case "created_by":
    case "last_edited_by":
      return <UserCircle className={className} />;
    case "formula":
      return <FunctionIcon className={className} />;
    default:
      return <Search className={className} />;
  }
}

// Render a rollup's numeric aggregate. Integers stay integer; everything
// else shows up to 2 decimal places without trailing zeros.
function formatRollupNumber(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return n
    .toFixed(2)
    .replace(/\.?0+$/, "")
    .replace(/\.$/, "");
}

// Render a scalar rollup value (show_original, count_unique result, etc.).
// Dates coming back as ISO strings are reformatted; numbers go through the
// numeric formatter; everything else stringifies as-is.
function formatRollupScalar(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number" && Number.isFinite(v)) return formatRollupNumber(v);
  if (typeof v === "string") {
    const t = Date.parse(v);
    if (Number.isFinite(t) && /\d{4}-\d{2}-\d{2}/.test(v)) {
      return new Date(t).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }
    return v;
  }
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

function CellValue({
  property,
  value,
  people,
  relatedRowTitles,
  row,
  rowValues,
  allProperties,
}: {
  property: DatabaseProperty;
  value: unknown;
  people?: SimplePerson[];
  relatedRowTitles?: Record<string, string>;
  row?: WorkspacePage;
  // Required for formula evaluation: rowValues + allProperties let us
  // resolve prop("Name") references. Other property types ignore them.
  rowValues?: Record<string, unknown>;
  allProperties?: DatabaseProperty[];
}) {
  // Auto types resolve from row metadata, not the row_values value.
  if (isAutoPropertyType(property.type)) {
    if (!row) return null;
    const autoValue = resolveAutoPropertyValue(
      property.type as AutoPropertyType,
      row,
    );
    if (autoValue === null) {
      return <span className="text-sm text-muted-foreground">—</span>;
    }
    if (
      property.type === "created_time" ||
      property.type === "last_edited_time"
    ) {
      const d = new Date(autoValue);
      return (
        <span className="text-sm text-muted-foreground tabular-nums">
          {d.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
          {" · "}
          {d.toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
          })}
        </span>
      );
    }
    // created_by / last_edited_by: autoValue is a person UUID
    const name = people?.find((p) => p.id === autoValue)?.name ?? "Unknown";
    return <span className="text-sm text-muted-foreground">{name}</span>;
  }

  // Formula cells have no stored value — they compute from other columns
  // at render time — so they must reach their switch case even when the
  // raw cell value is empty. Every other type renders nothing when unset.
  if ((value === null || value === undefined) && property.type !== "formula") {
    return null;
  }

  switch (property.type) {
    case "select":
    case "status": {
      const str = String(value);
      const opts = parsePropertyOptions(property);
      const option = opts.find((o) => o.label === str);
      const color = option?.color || "default";
      return (
        <Badge
          variant="outline"
          className={cn(
            "text-xs font-normal rounded-sm px-2",
            getStatusBadgeColor(color),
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
      const opts = parsePropertyOptions(property);
      return (
        <div className="flex flex-wrap gap-1">
          {items.map((label) => {
            const opt = opts.find((o) => o.label === label);
            return (
              <Badge
                key={label}
                variant="outline"
                className={cn(
                  "text-xs font-normal rounded-sm px-2",
                  getStatusBadgeColor(opt?.color || "default"),
                )}
              >
                {label}
              </Badge>
            );
          })}
        </div>
      );
    }

    case "person": {
      const ids = Array.isArray(value) ? value : [value];
      const names = ids
        .map((id) => people?.find((p) => p.id === id)?.name || "Unknown")
        .join(", ");
      return <span className="text-sm text-muted-foreground">{names}</span>;
    }

    case "date": {
      const parsed = parseDateValue(value);
      if (!parsed) return null;
      const opts = (property.options || {}) as DatePropertyOptions;
      return (
        <span className="text-sm text-muted-foreground tabular-nums">
          {formatDateValue(parsed, opts)}
        </span>
      );
    }

    case "url": {
      const urlStr = String(value);
      const href = normalizeExternalUrl(urlStr);
      if (!href) return null;
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-primary hover:underline truncate block max-w-[200px]"
          onClick={(e) => e.stopPropagation()}
        >
          {urlStr}
        </a>
      );
    }

    case "relation": {
      const ids = Array.isArray(value) ? (value as string[]) : [];
      if (ids.length === 0) return null;
      return (
        <div className="flex flex-wrap gap-1">
          {ids.map((id) => (
            <Badge
              key={id}
              variant="outline"
              className="text-xs font-normal rounded-sm px-2 text-blue-600 dark:text-blue-400"
            >
              {relatedRowTitles?.[id] || "..."}
            </Badge>
          ))}
        </div>
      );
    }

    case "rollup": {
      if (value === null || value === undefined) return null;
      const opts = (property.options || {}) as Record<string, unknown>;
      const aggregation = String(opts.aggregation || "");
      const isPercent =
        aggregation === "percent_empty" || aggregation === "percent_not_empty";

      // Show original (and legacy rollups that stored arrays) → badge list.
      if (Array.isArray(value)) {
        if (value.length === 0) return null;
        return (
          <div className="flex flex-wrap gap-1">
            {value.map((v, i) => (
              <Badge
                key={i}
                variant="outline"
                className="text-xs font-normal rounded-sm px-2"
              >
                {formatRollupScalar(v)}
              </Badge>
            ))}
          </div>
        );
      }

      // Numeric aggregation result.
      if (typeof value === "number" && Number.isFinite(value)) {
        const formatted = formatRollupNumber(value);
        return (
          <span className="text-sm tabular-nums text-muted-foreground">
            {isPercent ? `${formatted}%` : formatted}
          </span>
        );
      }

      // show_original single scalar — render as a compact badge so it
      // visually reads as a looked-up value rather than plain text.
      return (
        <Badge
          variant="outline"
          className="text-xs font-normal rounded-sm px-2"
        >
          {formatRollupScalar(value)}
        </Badge>
      );
    }

    case "checkbox": {
      const checked = value === true || value === "true" || value === 1;
      return (
        <span
          className={cn(
            "inline-flex items-center justify-center w-4 h-4 rounded border",
            checked
              ? "bg-primary border-primary text-primary-foreground"
              : "border-muted-foreground/40",
          )}
          aria-checked={checked}
          role="checkbox"
        >
          {checked && (
            <svg
              viewBox="0 0 16 16"
              className="w-3 h-3"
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
          )}
        </span>
      );
    }

    case "email": {
      const email = String(value);
      if (!email) return null;
      return (
        <a
          href={`mailto:${email}`}
          className="text-sm text-primary hover:underline truncate block max-w-[220px]"
          onClick={(e) => e.stopPropagation()}
        >
          {email}
        </a>
      );
    }

    case "phone": {
      const phone = String(value);
      if (!phone) return null;
      return (
        <a
          href={`tel:${phone.replace(/[^\d+]/g, "")}`}
          className="text-sm text-primary hover:underline truncate block"
          onClick={(e) => e.stopPropagation()}
        >
          {phone}
        </a>
      );
    }

    case "file":
      return <FileCellDisplay value={value} />;

    case "formula": {
      // Notion-style formula: the expression lives on the PROPERTY
      // (property.options.expression), and we evaluate per-row by
      // resolving prop("Name") against the row's stored values.
      // Older rows might have a literal value cached at v - we ignore
      // it since the expression is the source of truth.
      const opts = (property.options ?? {}) as Record<string, unknown>;
      const expression =
        typeof opts.expression === "string"
          ? (opts.expression as string)
          : "";
      if (!expression) {
        return (
          <span className="text-sm text-muted-foreground italic">
            (no formula)
          </span>
        );
      }
      if (!allProperties || !rowValues) {
        return (
          <span className="text-sm text-muted-foreground italic">
            …
          </span>
        );
      }
      // Build a name → propertyId lookup so prop("Name") can find the
      // value. Names aren't unique by DB constraint but the UI prevents
      // duplicates in practice; first match wins for safety.
      const result = evaluateFormula(expression, {
        prop: (name) => {
          const target = allProperties.find((p) => p.name === name);
          if (!target) return null;
          // Auto-property types (created_time etc.) aren't in rowValues
          // — they're derived from the row metadata. We don't have the
          // row here for the auto resolver, so they return null in
          // formulas for now (matches Notion's behaviour when a
          // referenced property is unset on the row).
          return rowValues[target.id] ?? null;
        },
      });
      if (!result.ok) {
        return (
          <span
            className="text-sm text-destructive italic"
            title={result.error}
          >
            ⚠ formula error
          </span>
        );
      }
      const out = result.value;
      if (out == null || out === "") {
        return <span className="text-sm text-muted-foreground">—</span>;
      }
      if (typeof out === "boolean") {
        return <span className="text-sm">{out ? "✓" : "✗"}</span>;
      }
      if (typeof out === "number") {
        return (
          <span className="text-sm tabular-nums">
            {Number.isFinite(out) ? out : "—"}
          </span>
        );
      }
      return <span className="text-sm">{String(out)}</span>;
    }

    case "file":
    case "files": {
      const items = Array.isArray(value) ? value : [value];
      const files = items
        .map((it) => {
          if (typeof it === "string") return { url: it, name: it };
          if (it && typeof it === "object") {
            const o = it as { url?: string; name?: string; mimeType?: string };
            if (o.url)
              return { url: o.url, name: o.name || "", mimeType: o.mimeType };
          }
          return null;
        })
        .filter(
          (x): x is { url: string; name: string; mimeType?: string } => !!x,
        );
      if (files.length === 0) return null;
      return (
        <div className="flex flex-wrap gap-1">
          {files.map((f, i) => {
            const isImg =
              (f.mimeType && f.mimeType.startsWith("image/")) ||
              /\.(png|jpe?g|gif|webp|svg)(\?|#|$)/i.test(f.url);
            return (
              <a
                key={i}
                href={f.url}
                target="_blank"
                rel="noopener noreferrer"
                title={f.name}
                onClick={(e) => e.stopPropagation()}
                className={
                  isImg
                    ? "inline-block"
                    : "text-xs text-primary hover:underline truncate max-w-[140px]"
                }
              >
                {isImg ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={f.url}
                    alt={f.name}
                    className="h-6 w-6 rounded object-cover border border-border hover:ring-2 hover:ring-primary/40 transition"
                  />
                ) : (
                  f.name || f.url
                )}
              </a>
            );
          })}
        </div>
      );
    }

    default:
      return (
        <span className="text-sm text-muted-foreground">{String(value)}</span>
      );
  }
}

// ============================================================
// Inline editable cell
// ============================================================

/** Dropdown picker for select / status / multi_select cells with an
 *  inline "Create" affordance — Notion-parity. The previous editor only
 *  rendered existing options, so once a property's option list was
 *  empty the user had no path to add a value from the cell itself
 *  (they had to leave the table, open Edit options dialog, add the
 *  option, come back, click the cell, pick it). */
function SelectStatusEditor({
  opts,
  selected,
  isMulti,
  property,
  onCancel,
  onSelect,
  onCreated,
}: {
  opts: { label: string; color?: string }[];
  selected: string[];
  isMulti: boolean;
  property: DatabaseProperty;
  onCancel: () => void;
  onSelect: (label: string, alreadyChecked: boolean) => void;
  onCreated: (label: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);

  const trimmed = search.trim();
  const filtered = trimmed
    ? opts.filter((o) => o.label.toLowerCase().includes(trimmed.toLowerCase()))
    : opts;
  const exactMatch = opts.some(
    (o) => o.label.toLowerCase() === trimmed.toLowerCase(),
  );
  const showCreate = trimmed.length > 0 && !exactMatch;

  const createOption = async () => {
    if (!trimmed || creating) return;
    setCreating(true);
    // Existing options are stored at `options.options`. We append the
    // new entry with the default colour rather than picking randomly —
    // mirrors what the Edit-options dialog does for new entries.
    const existingOpts = parsePropertyOptions(property);
    const nextOptions = [
      ...existingOpts.map((o) => ({ label: o.label, color: o.color })),
      { label: trimmed, color: "default" },
    ];
    const ok = await updateDatabaseProperty(property.id, {
      options: { ...(property.options ?? {}), options: nextOptions },
    });
    setCreating(false);
    if (ok) {
      onCreated(trimmed);
    }
  };

  return (
    <div
      className="relative"
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
        if (e.key === "Enter") {
          e.preventDefault();
          if (showCreate) void createOption();
        }
      }}
    >
      <div
        className="absolute z-50 top-0 left-0 min-w-[160px] sm:min-w-[200px] max-w-[calc(100vw-1rem)] bg-popover border border-border rounded-md shadow-lg p-1"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) onCancel();
        }}
        tabIndex={-1}
      >
        <input
          autoFocus
          type="text"
          placeholder="Search or create..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full text-sm px-2 py-1.5 border-0 bg-transparent focus:outline-none border-b border-border/40 mb-1"
        />
        {filtered.map((opt) => {
          const checked = selected.includes(opt.label);
          return (
            <button
              key={opt.label}
              className={cn(
                "flex items-center gap-2 w-full text-left px-2 py-1.5 rounded text-sm hover:bg-muted/50",
                checked && "bg-muted",
              )}
              onClick={() => onSelect(opt.label, checked)}
            >
              <span
                className={cn(
                  "w-2 h-2 rounded-full shrink-0",
                  getStatusBadgeColor(opt.color || "default")
                    .split(" ")
                    .find((c) => c.startsWith("bg-")) || "bg-muted",
                )}
              />
              <Badge
                variant="outline"
                className={cn(
                  "text-xs font-normal rounded-sm px-1.5 pointer-events-none",
                  getStatusBadgeColor(opt.color || "default"),
                )}
              >
                {opt.label}
              </Badge>
              {checked && (
                <span className="ml-auto text-primary text-xs">✓</span>
              )}
            </button>
          );
        })}
        {showCreate && (
          <button
            className="flex items-center gap-2 w-full text-left px-2 py-1.5 rounded text-sm hover:bg-muted/50 text-muted-foreground"
            onClick={() => void createOption()}
            disabled={creating}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Create</span>
            <Badge
              variant="outline"
              className="text-xs font-normal rounded-sm px-1.5 pointer-events-none"
            >
              {trimmed}
            </Badge>
          </button>
        )}
        {filtered.length === 0 && !showCreate && (
          <p className="text-xs text-muted-foreground px-2 py-1">
            {opts.length === 0 ? "Type to create an option" : "No matches"}
          </p>
        )}
      </div>
    </div>
  );
}

// Inline relation picker — searches the configured related DB first,
// then falls back to all workspace pages so any page can be linked.
function InlineRelationPicker({
  property,
  value,
  rowId,
  relatedRowTitles,
  orgId,
  onSaved,
}: {
  property: DatabaseProperty;
  value: unknown;
  rowId: string;
  relatedRowTitles?: Record<string, string>;
  orgId?: string;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<{ id: string; title: string }[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [, startTransition] = useTransition();

  const selectedIds: string[] = Array.isArray(value) ? value : [];
  const opts = property.options as Record<string, unknown> | null;
  const relatedDbId = opts?.related_database_id as string | undefined;

  const handleOpen = async () => {
    setOpen(true);
    if (options.length > 0) return;
    setLoading(true);
    if (relatedDbId) {
      const rows = await getRelatedDatabaseRows(relatedDbId);
      setOptions(rows);
    } else if (orgId) {
      const pages = await getAllWorkspacePagesFlat(orgId);
      setOptions(
        pages.map((p) => ({ id: p.id, title: p.title || "Untitled" })),
      );
    }
    setLoading(false);
  };

  const filtered = search
    ? options.filter((o) =>
        o.title.toLowerCase().includes(search.toLowerCase()),
      )
    : options;

  const toggle = (id: string) => {
    const next = selectedIds.includes(id)
      ? selectedIds.filter((x) => x !== id)
      : [...selectedIds, id];
    startTransition(async () => {
      await updateRowValue(rowId, property.id, next);
      onSaved();
    });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div
          className="w-full min-h-[32px] px-2 py-1 cursor-pointer hover:bg-muted/40 rounded transition-colors flex flex-wrap gap-1 items-center"
          onClick={(e) => {
            e.stopPropagation();
            handleOpen();
          }}
        >
          {selectedIds.length > 0 ? (
            selectedIds.map((id) => (
              <Badge
                key={id}
                variant="outline"
                className="text-xs font-normal text-blue-600 dark:text-blue-400 rounded-sm px-1.5"
              >
                {relatedRowTitles?.[id] ||
                  options.find((o) => o.id === id)?.title ||
                  id.slice(0, 8)}
              </Badge>
            ))
          ) : (
            <span className="text-muted-foreground/40 text-xs">Empty</span>
          )}
        </div>
      </PopoverTrigger>
      <PopoverContent
        className="w-64 p-2"
        align="start"
        onClick={(e) => e.stopPropagation()}
      >
        <Input
          placeholder="Search pages…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-7 text-sm mb-2"
          autoFocus
        />
        <div className="max-h-52 overflow-y-auto space-y-0.5">
          {loading ? (
            <p className="text-xs text-muted-foreground p-2">Loading…</p>
          ) : filtered.length === 0 ? (
            <p className="text-xs text-muted-foreground p-2">No pages found</p>
          ) : (
            filtered.map((o) => (
              <button
                key={o.id}
                onClick={() => toggle(o.id)}
                className={`w-full text-left text-sm px-2 py-1.5 rounded flex items-center gap-2 transition-colors ${
                  selectedIds.includes(o.id)
                    ? "bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300"
                    : "hover:bg-muted/60"
                }`}
              >
                {selectedIds.includes(o.id) && (
                  <span className="text-blue-500 text-xs">✓</span>
                )}
                <span className="truncate">{o.title || "Untitled"}</span>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function EditableCell({
  property,
  value,
  rowId,
  people,
  relatedRowTitles,
  row,
  orgId,
  onSaved,
  rowValues,
  allProperties,
}: {
  property: DatabaseProperty;
  value: unknown;
  rowId: string;
  people?: SimplePerson[];
  relatedRowTitles?: Record<string, string>;
  row?: WorkspacePage;
  orgId?: string;
  onSaved: () => void;
  // Forwarded to CellValue for formula resolution. Other types ignore.
  rowValues?: Record<string, unknown>;
  allProperties?: DatabaseProperty[];
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>("");
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const opts = parsePropertyOptions(property);

  // Relation is editable inline via workspace-wide page picker.
  if (property.type === "relation") {
    return (
      <InlineRelationPicker
        property={property}
        value={value}
        rowId={rowId}
        relatedRowTitles={relatedRowTitles}
        orgId={orgId}
        onSaved={onSaved}
      />
    );
  }

  // Auto types and other read-only types skip the edit affordance entirely.
  if (isReadOnlyPropertyType(property.type)) {
    return (
      <div className="min-h-[28px] flex items-center px-1 -mx-1">
        <CellValue
          property={property}
          value={value}
          people={people}
          relatedRowTitles={relatedRowTitles}
          row={row}
          rowValues={rowValues}
          allProperties={allProperties}
        />
      </div>
    );
  }

  // File: chip list with upload button. Saves on every change so we
  // don't need a separate confirm step (matches the click-to-toggle
  // pattern used by checkbox below).
  if (property.type === "file") {
    return (
      <div
        className="min-h-[28px] flex items-center px-1 -mx-1"
        onClick={(e) => e.stopPropagation()}
      >
        <FileCellEditor
          value={value}
          pageId={rowId}
          compact
          onSave={(next) => save(next.length === 0 ? null : next)}
        />
      </div>
    );
  }

  // Checkbox toggles directly on click — no modal/dropdown.
  if (property.type === "checkbox") {
    const checked = value === true || value === "true" || value === 1;
    return (
      <div
        className="min-h-[28px] flex items-center cursor-pointer hover:bg-muted/40 rounded px-1 -mx-1"
        onClick={(e) => {
          e.stopPropagation();
          if (isPending) return;
          save(!checked);
        }}
      >
        <CellValue property={property} value={checked} />
      </div>
    );
  }

  const startEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (property.type === "relation" || property.type === "rollup") return;
    setDraft(
      value === null || value === undefined
        ? ""
        : Array.isArray(value)
          ? (value as string[]).join(",")
          : String(value),
    );
    setEditing(true);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const save = (val: unknown) => {
    startTransition(async () => {
      await updateRowValue(rowId, property.id, val);
      setEditing(false);
      onSaved();
    });
  };

  const cancel = () => {
    setEditing(false);
  };

  // Select / Status / Multi-select: dropdown picker
  if (
    property.type === "select" ||
    property.type === "status" ||
    property.type === "multi_select"
  ) {
    const isMulti = property.type === "multi_select";
    const selected: string[] = isMulti
      ? Array.isArray(value)
        ? (value as string[])
        : value
          ? String(value)
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : []
      : value
        ? [String(value)]
        : [];

    if (!editing) {
      return (
        <div
          className="min-h-[28px] flex items-center cursor-pointer hover:bg-muted/40 rounded px-1 -mx-1"
          onClick={startEdit}
        >
          <CellValue
            property={property}
            value={value}
            people={people}
            relatedRowTitles={relatedRowTitles}
          />
        </div>
      );
    }
    return (
      <SelectStatusEditor
        opts={opts}
        selected={selected}
        isMulti={isMulti}
        property={property}
        onCancel={cancel}
        onSelect={(label, alreadyChecked) => {
          if (isMulti) {
            const next = alreadyChecked
              ? selected.filter((s) => s !== label)
              : [...selected, label];
            save(next);
          } else {
            save(alreadyChecked ? null : label);
          }
        }}
        onCreated={(label) => {
          // Created option becomes the assigned value immediately so the
          // user doesn't have to click twice. onSaved() in save() also
          // refreshes the parent so the new option appears in any other
          // open cell editor / filter dropdown.
          if (isMulti) {
            save([...selected, label]);
          } else {
            save(label);
          }
        }}
      />
    );
  }

  // Person: checkbox list
  if (property.type === "person") {
    const selected: string[] = Array.isArray(value)
      ? (value as string[])
      : value
        ? [String(value)]
        : [];

    if (!editing) {
      return (
        <div
          className="min-h-[28px] flex items-center cursor-pointer hover:bg-muted/40 rounded px-1 -mx-1"
          onClick={startEdit}
        >
          <CellValue property={property} value={value} people={people} />
        </div>
      );
    }
    return (
      <div
        className="relative"
        onKeyDown={(e) => e.key === "Escape" && cancel()}
      >
        <div
          className="absolute z-50 top-0 left-0 min-w-[180px] max-h-[200px] overflow-y-auto bg-popover border border-border rounded-md shadow-lg p-1"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node))
              save(selected);
          }}
          tabIndex={-1}
        >
          {(people || []).map((person) => {
            const checked = selected.includes(person.id);
            return (
              <button
                key={person.id}
                className="flex items-center gap-2 w-full text-left px-2 py-1.5 rounded text-sm hover:bg-muted/50"
                onClick={() => {
                  const next = checked
                    ? selected.filter((id) => id !== person.id)
                    : [...selected, person.id];
                  save(next);
                }}
              >
                <Checkbox checked={checked} className="pointer-events-none" />
                <span className="text-sm">{person.name}</span>
              </button>
            );
          })}
          {(people || []).length === 0 && (
            <p className="text-xs text-muted-foreground px-2 py-1">
              No people available
            </p>
          )}
        </div>
      </div>
    );
  }

  // Date
  if (property.type === "date") {
    const dateVal = value ? String(value).slice(0, 10) : "";
    if (!editing) {
      return (
        <div
          className="min-h-[28px] flex items-center cursor-pointer hover:bg-muted/40 rounded px-1 -mx-1"
          onClick={startEdit}
        >
          <CellValue property={property} value={value} />
        </div>
      );
    }
    return (
      <input
        ref={inputRef}
        type="date"
        className="text-sm border border-border rounded px-1 py-0.5 bg-background outline-none focus:ring-1 focus:ring-primary w-full"
        defaultValue={dateVal}
        autoFocus
        onBlur={(e) => save(e.target.value || null)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") cancel();
        }}
        onClick={(e) => e.stopPropagation()}
      />
    );
  }

  // Files / File — read-only thumbnails (click opens image in new tab).
  // Editing files inline is not supported; users open the row detail to
  // attach/remove. Skipping the click-to-edit wrapper keeps the inner
  // anchor clickable instead of triggering a text input.
  if (property.type === "files" || property.type === "file") {
    return (
      <div className="min-h-[28px] flex items-center px-1 -mx-1">
        <CellValue
          property={property}
          value={value}
          people={people}
          relatedRowTitles={relatedRowTitles}
        />
      </div>
    );
  }

  // Text, Number, URL — simple input
  if (!editing) {
    return (
      <div
        className="min-h-[28px] flex items-center cursor-pointer hover:bg-muted/40 rounded px-1 -mx-1 group/cell"
        onClick={startEdit}
      >
        {value !== null && value !== undefined && String(value) !== "" ? (
          <CellValue
            property={property}
            value={value}
            people={people}
            relatedRowTitles={relatedRowTitles}
          />
        ) : (
          <span className="text-xs text-muted-foreground/30 opacity-0 group-hover/cell:opacity-100">
            Click to edit
          </span>
        )}
      </div>
    );
  }

  return (
    <input
      ref={inputRef}
      type={property.type === "number" ? "number" : "text"}
      className="text-sm border border-border rounded px-1 py-0.5 bg-background outline-none focus:ring-1 focus:ring-primary w-full"
      value={draft}
      autoFocus
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() =>
        save(
          property.type === "number"
            ? draft === ""
              ? null
              : Number(draft)
            : draft || null,
        )
      }
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") cancel();
      }}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

function ColumnHeaderMenu({
  property,
  properties,
  onDeleted,
}: {
  property: DatabaseProperty;
  properties: DatabaseProperty[];
  onDeleted: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(property.name);
  const [rollupConfigOpen, setRollupConfigOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [formulaConfigOpen, setFormulaConfigOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const isOptionType =
    property.type === "select" ||
    property.type === "status" ||
    property.type === "multi_select";

  if (renaming) {
    return (
      <input
        autoFocus
        className="text-xs bg-transparent border-b border-primary outline-none w-full"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => {
          if (name.trim() && name !== property.name) {
            startTransition(async () => {
              await updateDatabaseProperty(property.id, { name: name.trim() });
              onDeleted();
            });
          }
          setRenaming(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setRenaming(false);
            setName(property.name);
          }
        }}
      />
    );
  }

  return (
    <>
      <EmbedSafeMenu
        align="start"
        contentClassName="w-44"
        trigger={
          <button
            type="button"
            className="flex items-center gap-1.5 w-full text-left"
          >
            <PropertyIcon
              type={property.type}
              className="h-3.5 w-3.5 shrink-0"
            />
            {property.name}
          </button>
        }
      >
        <EmbedSafeMenuItem onSelect={() => setRenaming(true)}>
          <Pencil className="h-4 w-4 mr-2" />
          Rename
        </EmbedSafeMenuItem>
        <EmbedSafeSubMenu
          label={
            <>
              <PropertyIcon type={property.type} className="h-4 w-4 mr-2" />
              Change type
            </>
          }
        >
          {PROPERTY_TYPES.map((t) => (
            <EmbedSafeMenuItem
              key={t.value}
              onSelect={() => {
                if (t.value === property.type) return;
                startTransition(async () => {
                  await updateDatabaseProperty(property.id, {
                    type: t.value,
                  });
                  onDeleted();
                });
              }}
              className={cn(
                t.value === property.type && "bg-muted font-medium",
              )}
            >
              <PropertyIcon type={t.value} className="h-4 w-4 mr-2" />
              {t.label}
            </EmbedSafeMenuItem>
          ))}
        </EmbedSafeSubMenu>
        {property.type === "rollup" && (
          <EmbedSafeMenuItem onSelect={() => setRollupConfigOpen(true)}>
            <PropertyIcon type="rollup" className="h-4 w-4 mr-2" />
            Configure rollup
          </EmbedSafeMenuItem>
        )}
        {property.type === "formula" && (
          <EmbedSafeMenuItem onSelect={() => setFormulaConfigOpen(true)}>
            <PropertyIcon type="formula" className="h-4 w-4 mr-2" />
            Edit formula
          </EmbedSafeMenuItem>
        )}
        {isOptionType && (
          <EmbedSafeMenuItem onSelect={() => setOptionsOpen(true)}>
            <PropertyIcon type={property.type} className="h-4 w-4 mr-2" />
            Edit options
          </EmbedSafeMenuItem>
        )}
        {property.type === "date" && (
          <EmbedSafeSubMenu
            label={
              <>
                <PropertyIcon type="date" className="h-4 w-4 mr-2" />
                Date settings
              </>
            }
          >
            {(() => {
              const opts = (property.options || {}) as Record<string, unknown>;
              const includeTime = !!opts.include_time;
              const includeEnd = !!opts.include_end;
              const toggle = (key: string, next: boolean) => {
                startTransition(async () => {
                  await updateDatabaseProperty(property.id, {
                    options: { ...opts, [key]: next },
                  });
                  onDeleted();
                });
              };
              return (
                <>
                  <EmbedSafeMenuItem
                    closeOnSelect={false}
                    onSelect={() => toggle("include_time", !includeTime)}
                  >
                    <span className="mr-2 w-4 text-center">
                      {includeTime ? "✓" : ""}
                    </span>
                    Include time
                  </EmbedSafeMenuItem>
                  <EmbedSafeMenuItem
                    closeOnSelect={false}
                    onSelect={() => toggle("include_end", !includeEnd)}
                  >
                    <span className="mr-2 w-4 text-center">
                      {includeEnd ? "✓" : ""}
                    </span>
                    Allow date range
                  </EmbedSafeMenuItem>
                </>
              );
            })()}
          </EmbedSafeSubMenu>
        )}
        <EmbedSafeMenuSeparator />
        <EmbedSafeMenuItem
          className="text-destructive"
          disabled={isPending}
          onSelect={() => {
            startTransition(async () => {
              await deleteDatabaseProperty(property.id);
              onDeleted();
            });
          }}
        >
          <Trash2 className="h-4 w-4 mr-2" />
          Delete column
        </EmbedSafeMenuItem>
      </EmbedSafeMenu>
      {property.type === "rollup" && (
        <RollupConfigDialog
          open={rollupConfigOpen}
          onOpenChange={setRollupConfigOpen}
          property={property}
          properties={properties}
          onSaved={onDeleted}
        />
      )}
      {isOptionType && (
        <EditOptionsDialog
          open={optionsOpen}
          onOpenChange={setOptionsOpen}
          property={property}
          onSaved={onDeleted}
        />
      )}
      {property.type === "formula" && (
        <EditFormulaDialog
          open={formulaConfigOpen}
          onOpenChange={setFormulaConfigOpen}
          property={property}
          properties={properties}
          onSaved={onDeleted}
        />
      )}
    </>
  );
}

// Reconfigure an existing rollup's target property + aggregation in
// place — no need to delete and recreate the column. Source relation
// is read-only here (changing which relation drives the rollup would
// essentially be a new property, so we keep that as create-new-flow).
function RollupConfigDialog({
  open,
  onOpenChange,
  property,
  properties,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  property: DatabaseProperty;
  properties: DatabaseProperty[];
  onSaved: () => void;
}) {
  const opts = (property.options ?? {}) as Record<string, unknown>;
  const initialRelationId = String(opts.relation_property_id ?? "");
  const initialTargetPropId = String(opts.target_property_id ?? "");
  const initialAggregation = String(opts.aggregation ?? "count_all");

  const [relationId, setRelationId] = useState(initialRelationId);
  const [targetProps, setTargetProps] = useState<DatabaseProperty[]>([]);
  const [targetPropId, setTargetPropId] = useState(initialTargetPropId);
  const [aggregation, setAggregation] = useState(initialAggregation);
  const [isPending, startTransition] = useTransition();

  const relationProperties = properties.filter((p) => p.type === "relation");

  // When the dialog opens, reset to the property's current options and
  // hydrate the list of props available on the target database so the
  // user can swap what's being aggregated.
  useEffect(() => {
    if (!open) return;
    setRelationId(initialRelationId);
    setTargetPropId(initialTargetPropId);
    setAggregation(initialAggregation);
    const rel = properties.find((p) => p.id === initialRelationId);
    const relDbId = (rel?.options as Record<string, unknown> | null)
      ?.related_database_id as string | undefined;
    if (relDbId) {
      getDatabaseProperties(relDbId).then(setTargetProps);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleRelationChange = async (id: string) => {
    setRelationId(id);
    setTargetPropId("");
    const rel = properties.find((p) => p.id === id);
    const relDbId = (rel?.options as Record<string, unknown> | null)
      ?.related_database_id as string | undefined;
    if (relDbId) {
      const props = await getDatabaseProperties(relDbId);
      setTargetProps(props);
    } else {
      setTargetProps([]);
    }
  };

  const handleSave = () => {
    if (!relationId || !targetPropId) return;
    startTransition(async () => {
      const targetName =
        targetProps.find((p) => p.id === targetPropId)?.name || "";
      await updateDatabaseProperty(property.id, {
        options: {
          ...opts,
          relation_property_id: relationId,
          target_property_id: targetPropId,
          target_property_name: targetName,
          aggregation,
        },
      });
      onSaved();
      onOpenChange(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} modal={false}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Configure rollup</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">Relation</label>
            <EmbedSafeSelect
              value={relationId}
              onValueChange={handleRelationChange}
              placeholder="Select relation..."
              options={relationProperties.map((p) => ({
                value: p.id,
                label: p.name,
              }))}
            />
          </div>
          {targetProps.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground">Property</label>
              <EmbedSafeSelect
                value={targetPropId}
                onValueChange={setTargetPropId}
                placeholder="Select property..."
                options={targetProps.map((p) => ({
                  value: p.id,
                  label: p.name,
                }))}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">Calculate</label>
            <EmbedSafeSelect
              value={aggregation}
              onValueChange={setAggregation}
              options={ROLLUP_AGGREGATIONS.map((a) => ({
                value: a.value,
                label: a.label,
              }))}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={!relationId || !targetPropId || isPending}
          >
            {isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const SELECT_OPTION_COLORS = [
  "default",
  "gray",
  "brown",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
] as const;

// Saturated swatch classes used by the color picker grid in
// EditOptionsDialog. `getStatusBadgeColor` returns pale `bg-*-50` /
// `bg-*-950` shades meant for badge backgrounds (with darker text on
// top), which read as "all light grey" in the picker. The swatches
// need a stronger fill so each colour is visually distinguishable
// even in light mode.
const SWATCH_BG: Record<string, string> = {
  default: "bg-neutral-400",
  gray: "bg-gray-500",
  brown: "bg-amber-700",
  red: "bg-red-500",
  orange: "bg-orange-500",
  yellow: "bg-yellow-500",
  green: "bg-green-500",
  blue: "bg-blue-500",
  purple: "bg-purple-500",
  pink: "bg-pink-500",
};

function getSwatchBg(color: string): string {
  return SWATCH_BG[color] ?? SWATCH_BG.default;
}

// Edit the option list for a select / status / multi_select property.
// Notion-style: row per option with color dot, label input, delete button,
// and a footer "+ Add option" action. Saves the whole list in one
// updateDatabaseProperty call so it's atomic and one round-trip.
function EditOptionsDialog({
  open,
  onOpenChange,
  property,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  property: DatabaseProperty;
  onSaved: () => void;
}) {
  const [options, setOptions] = useState<{ label: string; color: string }[]>(
    [],
  );
  const [isPending, startTransition] = useTransition();

  // Hydrate from current property.options whenever the dialog opens so
  // we don't lose unsaved local edits between openings.
  // Depend on `property.id` (string, stable) instead of `property`
  // (object reference). The parent re-renders on every keystroke /
  // refetch and hands us a fresh property object even when its id /
  // options haven't changed — depending on the object reference made
  // this effect fire mid-edit, blowing away user-added options before
  // they could be saved. property.id is stable for the lifetime of
  // the row; we read the latest property.options off the closure when
  // the effect does run.
  useEffect(() => {
    if (!open) return;
    const parsed = parsePropertyOptions(property);
    setOptions(parsed.map((o) => ({ label: o.label, color: o.color })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, property.id]);

  // Which row's color picker is currently expanded. Inline (no portal)
  // so it composes with the surrounding Radix Dialog without z-index /
  // pointer-event conflicts — the old DropdownMenu portal nested under
  // the Dialog's modal overlay sometimes swallowed the trigger click.
  const [openColorPicker, setOpenColorPicker] = useState<number | null>(null);

  const handleAdd = () => {
    setOptions((prev) => [...prev, { label: "", color: "default" }]);
  };

  const handleLabelChange = (idx: number, label: string) => {
    setOptions((prev) => prev.map((o, i) => (i === idx ? { ...o, label } : o)));
  };

  const handleColorChange = (idx: number, color: string) => {
    setOptions((prev) => prev.map((o, i) => (i === idx ? { ...o, color } : o)));
    setOpenColorPicker(null);
  };

  const handleDelete = (idx: number) => {
    setOptions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = () => {
    // Drop empty labels, dedupe by label (last wins).
    const cleaned = options
      .map((o) => ({ label: o.label.trim(), color: o.color }))
      .filter((o) => o.label.length > 0);
    const seen = new Map<string, { label: string; color: string }>();
    for (const o of cleaned) seen.set(o.label, o);
    const finalOptions = Array.from(seen.values());

    startTransition(async () => {
      const existingOpts = (property.options ?? {}) as Record<string, unknown>;
      await updateDatabaseProperty(property.id, {
        options: { ...existingOpts, options: finalOptions },
      });
      onOpenChange(false);
      onSaved();
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} modal={false}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Edit options — {property.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-2 py-2 max-h-[50vh] overflow-y-auto">
          {options.length === 0 && (
            <p className="text-xs text-muted-foreground py-2 text-center">
              No options yet — click &quot;Add option&quot; below.
            </p>
          )}
          {options.map((opt, idx) => (
            <div key={idx} className="rounded hover:bg-muted/30 p-1.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setOpenColorPicker((cur) => (cur === idx ? null : idx))
                  }
                  className="shrink-0 w-5 h-5 rounded-full border border-border flex items-center justify-center"
                  aria-label="Pick color"
                  aria-expanded={openColorPicker === idx}
                >
                  <span
                    className={cn("w-3 h-3 rounded-full", getSwatchBg(opt.color))}
                  />
                </button>
                <Input
                  value={opt.label}
                  onChange={(e) => handleLabelChange(idx, e.target.value)}
                  placeholder="Option name"
                  className="h-8 text-sm flex-1"
                />
                <button
                  type="button"
                  onClick={() => handleDelete(idx)}
                  className="shrink-0 p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                  aria-label="Delete option"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              {openColorPicker === idx && (
                <div className="mt-2 flex flex-wrap gap-1.5 pl-7 pr-7">
                  {SELECT_OPTION_COLORS.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => handleColorChange(idx, c)}
                      className={cn(
                        "w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors",
                        c === opt.color
                          ? "border-primary"
                          : "border-transparent hover:border-foreground/30",
                      )}
                      title={c}
                      aria-label={`Color ${c}`}
                    >
                      <span
                        className={cn("w-4 h-4 rounded-full", getSwatchBg(c))}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        <button
          onClick={handleAdd}
          className="w-full flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted/30 rounded"
        >
          <Plus className="h-3.5 w-3.5" />
          Add option
        </button>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isPending}>
            {isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Edit the expression for a formula property. The expression lives at
// property.options.expression and is evaluated per-row at render time
// (see the "formula" case in CellDisplay). We validate the syntax here
// with a stub resolver so a broken formula is caught before it's saved.
function EditFormulaDialog({
  open,
  onOpenChange,
  property,
  properties,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  property: DatabaseProperty;
  properties: DatabaseProperty[];
  onSaved: () => void;
}) {
  const [expression, setExpression] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    const opts = (property.options ?? {}) as Record<string, unknown>;
    setExpression(typeof opts.expression === "string" ? opts.expression : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, property.id]);

  // Live syntax check: evaluate against a resolver that returns null for
  // every prop, so we only surface parse/structure errors (not value ones).
  const validation = useMemo(() => {
    if (!expression.trim()) return { ok: true as const };
    const res = evaluateFormula(expression, { prop: () => null });
    return res.ok ? { ok: true as const } : { ok: false as const, error: res.error };
  }, [expression]);

  // Other property names the formula can reference via prop("Name").
  const refNames = properties
    .filter((p) => p.id !== property.id && p.type !== "formula")
    .map((p) => p.name)
    .filter(Boolean);

  const handleSave = () => {
    startTransition(async () => {
      const existingOpts = (property.options ?? {}) as Record<string, unknown>;
      await updateDatabaseProperty(property.id, {
        options: { ...existingOpts, expression: expression.trim() },
      });
      onOpenChange(false);
      onSaved();
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} modal={false}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>Edit formula — {property.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <Textarea
            value={expression}
            onChange={(e) => setExpression(e.target.value)}
            placeholder={'prop("Price") * prop("Qty")'}
            className="font-mono text-sm min-h-[88px]"
            spellCheck={false}
            autoFocus
          />
          {!validation.ok && (
            <p className="text-xs text-destructive">⚠ {validation.error}</p>
          )}
          <div className="text-xs text-muted-foreground space-y-1">
            <p>
              Reference a column with{" "}
              <code className="rounded bg-muted px-1">prop(&quot;Name&quot;)</code>.
              Functions: if, concat, round, floor, ceil, abs, min, max, upper,
              lower, contains, length, empty.
            </p>
            {refNames.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {refNames.slice(0, 12).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() =>
                      setExpression((cur) => `${cur}prop("${n}")`)
                    }
                    className="rounded border border-dashed border-border px-1.5 py-0.5 hover:bg-muted/40"
                  >
                    {n}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isPending || !validation.ok}>
            {isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddPropertyButton({
  databaseId,
  properties,
  onAdded,
}: {
  databaseId: string;
  properties: DatabaseProperty[];
  onAdded: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState("text");
  const [isPending, startTransition] = useTransition();

  // Relation config
  const [databases, setDatabases] = useState<{ id: string; title: string }[]>(
    [],
  );
  const [relatedDbId, setRelatedDbId] = useState("");

  // Rollup config
  const [rollupRelationId, setRollupRelationId] = useState("");
  const [rollupTargetProps, setRollupTargetProps] = useState<
    DatabaseProperty[]
  >([]);
  const [rollupTargetPropId, setRollupTargetPropId] = useState("");
  const [rollupAggregation, setRollupAggregation] = useState("count_all");

  // Formula config
  const [formulaExpr, setFormulaExpr] = useState("");

  const relationProperties = properties.filter((p) => p.type === "relation");

  const handleTypeChange = async (newType: string) => {
    setType(newType);
    if (newType === "relation" && databases.length === 0) {
      const dbs = await getAvailableDatabases();
      setDatabases(dbs.filter((d) => d.id !== databaseId));
    }
  };

  const handleRollupRelationChange = async (relationPropId: string) => {
    setRollupRelationId(relationPropId);
    const relProp = properties.find((p) => p.id === relationPropId);
    const relDbId = (relProp?.options as Record<string, unknown> | null)
      ?.related_database_id as string;
    if (relDbId) {
      const props = await getDatabaseProperties(relDbId);
      setRollupTargetProps(props);
    }
  };

  const handleCreate = () => {
    if (!name.trim()) return;
    startTransition(async () => {
      let options: Record<string, unknown> | undefined;

      if (type === "relation" && relatedDbId) {
        const relDb = databases.find((d) => d.id === relatedDbId);
        // Create forward relation
        const forwardProp = await createDatabaseProperty(databaseId, {
          name: name.trim(),
          type: "relation",
          options: {
            related_database_id: relatedDbId,
            related_database_title: relDb?.title || "",
            is_bidirectional: true,
          },
        });
        // Create reverse relation on target database
        if (forwardProp) {
          const currentDb = databases.find((d) => d.id === databaseId);
          const reverseProp = await createDatabaseProperty(relatedDbId, {
            name: currentDb?.title || "Related",
            type: "relation",
            options: {
              related_database_id: databaseId,
              related_database_title: currentDb?.title || "",
              is_bidirectional: true,
              reverse_property_id: forwardProp.id,
              is_reverse: true,
            },
          });
          // Update forward with reverse ID
          if (reverseProp) {
            await updateDatabaseProperty(forwardProp.id, {
              options: {
                ...forwardProp.options,
                reverse_property_id: reverseProp.id,
              },
            });
          }
        }
      } else if (type === "rollup") {
        options = {
          relation_property_id: rollupRelationId,
          target_property_id: rollupTargetPropId,
          target_property_name:
            rollupTargetProps.find((p) => p.id === rollupTargetPropId)?.name ||
            "",
          aggregation: rollupAggregation,
        };
        await createDatabaseProperty(databaseId, {
          name: name.trim(),
          type,
          options,
        });
      } else if (type === "formula") {
        await createDatabaseProperty(databaseId, {
          name: name.trim(),
          type,
          options: { expression: formulaExpr.trim() },
        });
      } else {
        await createDatabaseProperty(databaseId, {
          name: name.trim(),
          type,
          options,
        });
      }

      setName("");
      setType("text");
      setRelatedDbId("");
      setRollupRelationId("");
      setRollupTargetPropId("");
      setFormulaExpr("");
      setOpen(false);
      onAdded();
    });
  };

  return (
    <>
      {/* Keep editor focus on pointer/mouse-down so clicking "+" inside the
          inline-DB embed doesn't blur the ProseMirror editor (which would
          remount the embed and discard this open state before the dialog
          shows — the "+ just scrolls to top, nothing happens" bug). */}
      <button
        className="flex items-center gap-1 px-3 py-1.5 text-xs text-muted-foreground/70 hover:text-muted-foreground hover:bg-muted/30 transition-colors whitespace-nowrap"
        onPointerDown={(e) => e.preventDefault()}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(true)}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
      <Dialog open={open} onOpenChange={setOpen} modal={false}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Add Property</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Input
              placeholder="Property name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  type !== "relation" &&
                  type !== "rollup"
                )
                  handleCreate();
              }}
            />
            <EmbedSafeSelect
              value={type}
              onValueChange={handleTypeChange}
              options={PROPERTY_TYPES.map((t) => ({
                value: t.value,
                label: t.label,
              }))}
            />

            {/* Relation: pick target database */}
            {type === "relation" && (
              <EmbedSafeSelect
                value={relatedDbId}
                onValueChange={setRelatedDbId}
                placeholder="Select database..."
                options={databases.map((db) => ({
                  value: db.id,
                  label: db.title || "Untitled",
                }))}
              />
            )}

            {/* Rollup: pick relation, target property, aggregation */}
            {type === "rollup" && (
              <>
                <EmbedSafeSelect
                  value={rollupRelationId}
                  onValueChange={handleRollupRelationChange}
                  placeholder="Select relation..."
                  options={relationProperties.map((p) => ({
                    value: p.id,
                    label: p.name,
                  }))}
                />
                {rollupTargetProps.length > 0 && (
                  <EmbedSafeSelect
                    value={rollupTargetPropId}
                    onValueChange={setRollupTargetPropId}
                    placeholder="Select property..."
                    options={rollupTargetProps.map((p) => ({
                      value: p.id,
                      label: p.name,
                    }))}
                  />
                )}
                <EmbedSafeSelect
                  value={rollupAggregation}
                  onValueChange={setRollupAggregation}
                  options={ROLLUP_AGGREGATIONS.map((a) => ({
                    value: a.value,
                    label: a.label,
                  }))}
                />
              </>
            )}

            {/* Formula: write an expression referencing other columns */}
            {type === "formula" && (
              <div className="space-y-1">
                <Textarea
                  value={formulaExpr}
                  onChange={(e) => setFormulaExpr(e.target.value)}
                  placeholder={'prop("Price") * prop("Qty")'}
                  className="font-mono text-sm min-h-[72px]"
                  spellCheck={false}
                />
                <p className="text-xs text-muted-foreground">
                  Reference a column with{" "}
                  <code className="rounded bg-muted px-1">
                    prop(&quot;Name&quot;)
                  </code>
                  . You can refine it later from the column menu.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={
                !name.trim() ||
                isPending ||
                (type === "relation" && !relatedDbId) ||
                (type === "rollup" &&
                  (!rollupRelationId || !rollupTargetPropId))
              }
            >
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ============================================================
// Filter types & helpers
// ============================================================

interface ActiveFilter {
  propertyId: string; // "title" for title column, or property.id
  operator: string;
  value: string;
}

type SortDirection = "asc" | "desc" | null;

interface ActiveSort {
  propertyId: string; // "title" or property.id
  direction: "asc" | "desc";
}

const FILTER_OPERATORS: Record<string, { label: string; value: string }[]> = {
  text: [
    { label: "Contains", value: "contains" },
    { label: "Does not contain", value: "not_contains" },
    { label: "Is", value: "is" },
    { label: "Is not", value: "is_not" },
    { label: "Is empty", value: "is_empty" },
    { label: "Is not empty", value: "is_not_empty" },
  ],
  number: [
    { label: "=", value: "eq" },
    { label: "!=", value: "neq" },
    { label: ">", value: "gt" },
    { label: "<", value: "lt" },
    { label: ">=", value: "gte" },
    { label: "<=", value: "lte" },
    { label: "Is empty", value: "is_empty" },
    { label: "Is not empty", value: "is_not_empty" },
  ],
  select: [
    { label: "Is", value: "is" },
    { label: "Is not", value: "is_not" },
    { label: "Is empty", value: "is_empty" },
    { label: "Is not empty", value: "is_not_empty" },
  ],
  date: [
    { label: "Is", value: "is" },
    { label: "Before", value: "before" },
    { label: "After", value: "after" },
    { label: "Is empty", value: "is_empty" },
    { label: "Is not empty", value: "is_not_empty" },
  ],
};

function getOperatorsForType(type: string) {
  if (type === "status" || type === "multi_select")
    return FILTER_OPERATORS.select;
  if (type === "title") return FILTER_OPERATORS.text;
  return FILTER_OPERATORS[type] || FILTER_OPERATORS.text;
}

function getCellStringValue(
  row: WorkspacePage,
  propertyId: string,
  rowValues: Record<string, unknown>,
  titlePropId: string | undefined,
  people?: SimplePerson[],
): string {
  if (propertyId === "title") {
    return (
      row.title ||
      (titlePropId ? (rowValues[titlePropId] as string) : "") ||
      ""
    ).toLowerCase();
  }
  const val = rowValues[propertyId];
  if (val === null || val === undefined) return "";
  if (Array.isArray(val)) {
    // For person arrays, resolve names
    return val
      .map((v) => {
        const person = people?.find((p) => p.id === v);
        return person ? person.name : String(v);
      })
      .join(", ")
      .toLowerCase();
  }
  return String(val).toLowerCase();
}

function matchesFilter(
  row: WorkspacePage,
  filter: ActiveFilter,
  rowValues: Record<string, unknown>,
  titlePropId: string | undefined,
  people?: SimplePerson[],
): boolean {
  const cellVal = getCellStringValue(
    row,
    filter.propertyId,
    rowValues,
    titlePropId,
    people,
  );
  const filterVal = filter.value.toLowerCase();

  switch (filter.operator) {
    case "contains":
      return cellVal.includes(filterVal);
    case "not_contains":
      return !cellVal.includes(filterVal);
    case "is":
      return cellVal === filterVal;
    case "is_not":
      return cellVal !== filterVal;
    case "is_empty":
      return cellVal === "";
    case "is_not_empty":
      return cellVal !== "";
    case "eq":
      return Number(cellVal) === Number(filterVal);
    case "neq":
      return Number(cellVal) !== Number(filterVal);
    case "gt":
      return Number(cellVal) > Number(filterVal);
    case "lt":
      return Number(cellVal) < Number(filterVal);
    case "gte":
      return Number(cellVal) >= Number(filterVal);
    case "lte":
      return Number(cellVal) <= Number(filterVal);
    case "before":
      return cellVal < filterVal;
    case "after":
      return cellVal > filterVal;
    default:
      return true;
  }
}

const PAGE_SIZE = 50;

// ============================================================
// Sortable table row (drag-reorder, ungrouped path only)
// ============================================================

function SortableTr({
  id,
  className,
  style,
  onClick,
  children,
}: {
  id: string;
  className?: string;
  style?: React.CSSProperties;
  onClick?: React.MouseEventHandler<HTMLTableRowElement>;
  children: (handleProps: {
    setActivatorNodeRef: (node: HTMLElement | null) => void;
    listeners: React.HTMLAttributes<HTMLElement>;
    attributes: React.HTMLAttributes<HTMLElement>;
  }) => React.ReactNode;
}) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    listeners,
    attributes,
    isDragging,
  } = useSortable({ id });
  const combinedStyle: React.CSSProperties = {
    ...style,
    transform: DndCSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : undefined,
    position: isDragging ? "relative" : undefined,
    zIndex: isDragging ? 10 : undefined,
  };
  return (
    <tr
      ref={setNodeRef}
      style={combinedStyle}
      className={className}
      onClick={onClick}
    >
      {children({
        setActivatorNodeRef,
        listeners: (listeners ?? {}) as React.HTMLAttributes<HTMLElement>,
        attributes: (attributes ?? {}) as React.HTMLAttributes<HTMLElement>,
      })}
    </tr>
  );
}

// ============================================================
// Main component
// ============================================================

export function DatabaseTableView({
  databaseId,
  properties,
  rows,
  values,
  people,
  orgSlug,
  orgId,
  relatedRowTitles,
  templates = [],
  view,
}: DatabaseTableViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const titleProp = properties.find((p) => p.type === "title");
  const otherProps = properties.filter((p) => p.type !== "title");

  // Relation cells hold an array of related-row ids; the human titles live in
  // another database, so they aren't in `values`. The server can pre-supply
  // them via `relatedRowTitles`, but the paginated row loaders don't — which
  // left read-only relation cells rendering "..." (the editable picker masked
  // this with its own options fallback). Resolve any still-unknown ids on the
  // client in ONE batched round-trip (getRelatedRowTitles → `.in(id)`), only
  // when relation properties actually exist, and merge them in. Server-supplied
  // titles win; an `attemptedRef` ensures ids that don't resolve (e.g. a
  // deleted related row) are never refetched, so this can't loop.
  const relationPropIds = useMemo(
    () => properties.filter((p) => p.type === "relation").map((p) => p.id),
    [properties],
  );
  const [fetchedRelatedTitles, setFetchedRelatedTitles] = useState<
    Record<string, string>
  >({});
  const mergedRelatedTitles = useMemo(
    () => ({ ...fetchedRelatedTitles, ...(relatedRowTitles ?? {}) }),
    [fetchedRelatedTitles, relatedRowTitles],
  );
  const attemptedRelationIds = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (relationPropIds.length === 0) return;
    const missingSet = new Set<string>();
    for (const rowVals of Object.values(values)) {
      for (const propId of relationPropIds) {
        const v = rowVals?.[propId];
        if (!Array.isArray(v)) continue;
        for (const id of v as unknown[]) {
          if (
            typeof id === "string" &&
            id &&
            !mergedRelatedTitles[id] &&
            !attemptedRelationIds.current.has(id)
          ) {
            missingSet.add(id);
          }
        }
      }
    }
    if (missingSet.size === 0) return;
    const missing = Array.from(missingSet);
    missing.forEach((id) => attemptedRelationIds.current.add(id));
    let cancelled = false;
    void getRelatedRowTitles(missing).then((map) => {
      if (cancelled || !map || Object.keys(map).length === 0) return;
      setFetchedRelatedTitles((prev) => ({ ...prev, ...map }));
    });
    return () => {
      cancelled = true;
    };
  }, [values, relationPropIds, mergedRelatedTitles]);

  // Group-by state. Notion-parity: rows can be grouped by any property
  // whose values form a clean set of buckets (select, status, person,
  // checkbox, date). Persisted on the view's config so the choice
  // survives reload + applies for everyone reading the same view.
  // Local state mirrors the saved config so the dropdown feels
  // instant; the server write happens in the change handler.
  const initialGroupBy =
    typeof view?.config?.groupBy === "string"
      ? (view.config.groupBy as string)
      : "";
  const [groupByPropId, setGroupByPropId] = useState<string>(initialGroupBy);
  const groupableProps = useMemo(
    () =>
      properties.filter((p) =>
        [
          "select",
          "status",
          "person",
          "checkbox",
          "date",
          "multi_select",
        ].includes(p.type),
      ),
    [properties],
  );

  // Filter + sort state — initialized from view.config so refreshing
  // doesn't drop the user's saved view. Notion persists these in the
  // view's config; previously we only persisted group-by. Cast through
  // unknown because the config object is loosely typed (Record<string, unknown>).
  const persistedFilters = useMemo(() => {
    const f = view?.config?.filters;
    return Array.isArray(f) ? (f as ActiveFilter[]) : [];
  }, [view?.config]);
  const persistedSort = useMemo(() => {
    const s = view?.config?.sort as ActiveSort | undefined | null;
    return s ?? null;
  }, [view?.config]);
  // V1 of AND/OR: a single conjunction across all filters. Nested
  // groups are deferred — Notion's grouped UI is uncommon enough that
  // a flat list with one conjunction selector covers the vast majority
  // of real queries (e.g. "Status = Done OR Status = Validated").
  const persistedConjunction = useMemo(() => {
    const c = view?.config?.filterConjunction;
    return c === "or" ? "or" : "and";
  }, [view?.config]);
  const [filters, setFilters] = useState<ActiveFilter[]>(persistedFilters);
  const [filterConjunction, setFilterConjunction] = useState<"and" | "or">(
    persistedConjunction,
  );
  const [showFilterBar, setShowFilterBar] = useState(
    persistedFilters.length > 0,
  );
  const [sort, setSort] = useState<ActiveSort | null>(persistedSort);

  // Persist filter / sort changes to the view config. Fires fire-and-
  // forget so the UI stays snappy; errors get logged but don't surface
  // (same pattern handleGroupByChange uses for group-by).
  const persistViewConfig = useCallback(
    (next: {
      filters?: ActiveFilter[];
      sort?: ActiveSort | null;
      filterConjunction?: "and" | "or";
    }) => {
      if (!view?.id) return;
      void updateDatabaseView(view.id, {
        config: { ...(view.config ?? {}), ...next },
      }).catch((err) => {
        console.warn("[database-table-view] persist view config failed", err);
      });
    },
    [view?.id, view?.config],
  );

  // Pagination state
  const [page, setPage] = useState(0);

  // Filterable properties (title + all others)
  const filterableProps = useMemo(
    () => [
      { id: "title", name: titleProp?.name || "Title", type: "title" as const },
      ...otherProps.map((p) => ({ id: p.id, name: p.name, type: p.type })),
    ],
    [titleProp, otherProps],
  );

  // Optimistic delete: when the user clicks a row's delete action we
  // hide the row from the rendered table the same tick rather than
  // waiting for the server roundtrip + router.refresh to revalidate
  // the parent's query. Without this the row sits visible (often
  // dimmed by the pending transition) for 200-500ms minimum, longer
  // on a cold function — read by users as "delete didn't do anything".
  // We track ids rather than mutating the parent's `rows` prop so a
  // server-side failure can simply un-hide via `revertOptimisticDelete`
  // and the source-of-truth remains the props.
  const [locallyDeletedIds, setLocallyDeletedIds] = useState<Set<string>>(
    new Set(),
  );

  // Apply filters. Conjunction picks between AND (every) and OR (some).
  // Notion-style: a single conjunction across all filters in the group.
  // Single-filter groups behave the same under either conjunction.
  const filteredRows = useMemo(() => {
    const visible =
      locallyDeletedIds.size === 0
        ? rows
        : rows.filter((r) => !locallyDeletedIds.has(r.id));
    if (filters.length === 0) return visible;
    const evaluator = filterConjunction === "or" ? "some" : "every";
    return visible.filter((row) => {
      const rowValues = values[row.id] || {};
      return filters[evaluator]((f) =>
        matchesFilter(row, f, rowValues, titleProp?.id, people),
      );
    });
  }, [
    rows,
    locallyDeletedIds,
    filters,
    filterConjunction,
    values,
    titleProp?.id,
    people,
  ]);

  // Apply sorting
  const sortedRows = useMemo(() => {
    if (!sort) return filteredRows;
    const sorted = [...filteredRows];
    sorted.sort((a, b) => {
      const aVals = values[a.id] || {};
      const bVals = values[b.id] || {};
      const aStr = getCellStringValue(
        a,
        sort.propertyId,
        aVals,
        titleProp?.id,
        people,
      );
      const bStr = getCellStringValue(
        b,
        sort.propertyId,
        bVals,
        titleProp?.id,
        people,
      );

      // Try numeric comparison
      const aNum = Number(aStr);
      const bNum = Number(bStr);
      if (!isNaN(aNum) && !isNaN(bNum)) {
        return sort.direction === "asc" ? aNum - bNum : bNum - aNum;
      }

      const cmp = aStr.localeCompare(bStr);
      return sort.direction === "asc" ? cmp : -cmp;
    });
    return sorted;
  }, [filteredRows, sort, values, titleProp?.id, people]);

  // Group rows by the chosen property. Returns null when no group-by
  // is active so the existing pagination flow runs unchanged. When
  // active, returns a Map<groupKey, rows> in the property's option
  // order (or alphabetical for non-enumerable types).
  //
  // Multi-select rows belong to every group in their value array; for
  // simplicity we put them in the FIRST value's group only — a row
  // appearing twice on screen is more confusing than one bucket
  // assignment. Empty values land in a synthetic "(none)" group at
  // the end so they don't disappear from view.
  const groupedRows = useMemo(() => {
    if (!groupByPropId) return null;
    const prop = properties.find((p) => p.id === groupByPropId);
    if (!prop) return null;

    const buckets = new Map<string, WorkspacePage[]>();
    const NONE_KEY = "__none__";

    const keyForRow = (row: WorkspacePage): string => {
      const raw = (values[row.id] || {})[prop.id];
      if (raw == null || raw === "") return NONE_KEY;
      if (Array.isArray(raw)) {
        const first = raw[0];
        return first ? String(first) : NONE_KEY;
      }
      if (typeof raw === "boolean") return raw ? "true" : "false";
      return String(raw);
    };

    for (const row of sortedRows) {
      const k = keyForRow(row);
      const list = buckets.get(k) ?? [];
      list.push(row);
      buckets.set(k, list);
    }

    // Stable order: select/status options in their declared order, then
    // any "out of options" buckets in insertion order, then "(none)" last.
    const orderedKeys: string[] = [];
    const opts = (prop.options as { options?: { value: string }[] } | null)
      ?.options;
    if (Array.isArray(opts)) {
      for (const o of opts) {
        if (buckets.has(o.value)) orderedKeys.push(o.value);
      }
    }
    for (const k of buckets.keys()) {
      if (k !== NONE_KEY && !orderedKeys.includes(k)) orderedKeys.push(k);
    }
    if (buckets.has(NONE_KEY)) orderedKeys.push(NONE_KEY);

    return orderedKeys.map((k) => ({
      key: k,
      rows: buckets.get(k) ?? [],
      isNone: k === NONE_KEY,
    }));
  }, [groupByPropId, properties, sortedRows, values]);

  // Persist a new group-by selection to the view's config so the
  // choice is shared across sessions and viewers.
  const handleGroupByChange = useCallback(
    (nextPropId: string) => {
      setGroupByPropId(nextPropId);
      setPage(0);
      if (!view?.id) return;
      void updateDatabaseView(view.id, {
        config: { ...(view.config ?? {}), groupBy: nextPropId },
      });
    },
    [view?.id, view?.config],
  );

  // Pagination — only used when grouping is OFF. With groups active
  // the table renders every group inline (Notion-style), no paging.
  const totalPages = Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE));
  const paginatedRows = useMemo(() => {
    const start = page * PAGE_SIZE;
    return sortedRows.slice(start, start + PAGE_SIZE);
  }, [sortedRows, page]);

  // (Drag-reorder hooks moved below handleRefresh — see SortableTr usage.)

  // Reset page when filters/sort change
  const addFilter = useCallback(() => {
    const firstProp = filterableProps[0];
    if (!firstProp) return;
    const ops = getOperatorsForType(firstProp.type);
    setFilters((prev) => {
      const next = [
        ...prev,
        { propertyId: firstProp.id, operator: ops[0].value, value: "" },
      ];
      persistViewConfig({ filters: next });
      return next;
    });
    setShowFilterBar(true);
    setPage(0);
  }, [filterableProps, persistViewConfig]);

  const removeFilter = useCallback(
    (index: number) => {
      setFilters((prev) => {
        const next = prev.filter((_, i) => i !== index);
        persistViewConfig({ filters: next });
        return next;
      });
      setPage(0);
    },
    [persistViewConfig],
  );

  const updateFilter = useCallback(
    (index: number, updates: Partial<ActiveFilter>) => {
      setFilters((prev) => {
        const next = prev.map((f, i) => {
          if (i !== index) return f;
          const updated = { ...f, ...updates };
          // Reset operator when property changes
          if (updates.propertyId && updates.propertyId !== f.propertyId) {
            const prop = filterableProps.find(
              (p) => p.id === updates.propertyId,
            );
            const ops = getOperatorsForType(prop?.type || "text");
            updated.operator = ops[0].value;
            updated.value = "";
          }
          return updated;
        });
        persistViewConfig({ filters: next });
        return next;
      });
      setPage(0);
    },
    [filterableProps, persistViewConfig],
  );

  const toggleSort = useCallback(
    (propertyId: string) => {
      setSort((prev) => {
        let next: ActiveSort | null;
        if (!prev || prev.propertyId !== propertyId) {
          next = { propertyId, direction: "asc" };
        } else if (prev.direction === "asc") {
          next = { propertyId, direction: "desc" };
        } else {
          next = null; // third click removes sort
        }
        persistViewConfig({ sort: next });
        return next;
      });
      setPage(0);
    },
    [persistViewConfig],
  );

  // Broadcast channel — notifies other users viewing this database
  // when any mutation lands. Uses broadcast (not postgres_changes) to
  // avoid the RLS delivery problem documented in comment-highlights.tsx.
  const notifyMutationRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!databaseId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`db-changes:${databaseId}`)
      .on("broadcast", { event: "mutation" }, () => {
        router.refresh();
        // Another tab/user changed this DB — let an inline embed of it in this
        // tab refetch too (router.refresh alone won't update the embed's
        // client-fetched data).
        notifyDbMutated(databaseId);
      })
      .subscribe();
    notifyMutationRef.current = () => {
      channel.send({ type: "broadcast", event: "mutation", payload: {} });
    };
    return () => {
      notifyMutationRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [databaseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRefresh = useCallback(() => {
    router.refresh();
    notifyMutationRef.current?.();
    // Refresh an inline embed of this database in the same tab (e.g. a column
    // rename / add-property made from the embed's own table).
    notifyDbMutated(databaseId);
  }, [router, databaseId]);

  // Drag-reorder (P1-D-1). Pointer sensor with an 8px activation
  // distance so single clicks on cells / row navigation don't get
  // hijacked. Used only on the ungrouped path — reordering across
  // groups is a different gesture (changes the grouping property).
  const rowDragSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );
  const sortableIds = useMemo(
    () => paginatedRows.map((r) => r.id),
    [paginatedRows],
  );
  const handleRowDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const list = paginatedRows;
      const fromIdx = list.findIndex((r) => r.id === active.id);
      const toIdx = list.findIndex((r) => r.id === over.id);
      if (fromIdx === -1 || toIdx === -1) return;
      const isMoveDown = fromIdx < toIdx;
      // For move-down, neighbors at the drop slot are `over` and
      // whatever follows it. For move-up, neighbors are whatever
      // precedes `over` and `over` itself.
      const before = isMoveDown ? list[toIdx] : list[toIdx - 1];
      const after = isMoveDown ? list[toIdx + 1] : list[toIdx];
      const beforePos = before
        ? Number((before as { position?: number }).position ?? 0)
        : 0;
      const afterPos = after
        ? Number((after as { position?: number }).position ?? beforePos + 2000)
        : beforePos + 2000;
      const newPos = (beforePos + afterPos) / 2;
      void updateDatabaseRowPosition(String(active.id), newPos);
      handleRefresh();
    },
    [paginatedRows, handleRefresh],
  );

  // NOTE: router.push is intentionally kept OUTSIDE startTransition.
  // When navigation happens inside a transition, Next.js skips the loading.tsx
  // fallback and keeps the OLD page visible until SSR completes — which feels
  // like a "hang". Plain async + router.push lets loading.tsx render instantly.
  //
  // Optimistic id: client allocates the row's UUID up front and we
  // navigate immediately. Server uses the same id, so by the time the
  // detail page mounts the row is in the database. Without this the
  // user clicked "+ New page" and stared at the table for the full
  // server round-trip before navigation kicked in.
  const handleAddRowBlank = () => {
    if (!databaseId) return;
    const newId = crypto.randomUUID();
    router.push(workspacePageHref(orgSlug, { id: newId, title: "Untitled" }));
    void createDatabaseRow(databaseId, "Untitled", undefined, newId);
  };

  const handleAddRowFromTemplate = async (templateId: string) => {
    if (!databaseId) return;
    const newId = crypto.randomUUID();
    // Create FIRST, then navigate. A template create does extra work (child
    // pages + content writes), so optimistic navigation aborts the in-flight
    // server action mid-insert (ECONNRESET) — leaving no row and a 404. Await
    // guarantees the row exists before we route to it. (Blank create stays
    // optimistic; it's a single fast insert.)
    const created = await createDatabaseRowFromTemplate(
      databaseId,
      templateId,
      "Untitled",
      undefined,
      newId,
    );
    router.push(
      workspacePageHref(orgSlug, created ?? { id: newId, title: "Untitled" }),
    );
  };

  const handleDeleteRow = (rowId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    // Hide the row immediately so the click registers visually; the
    // server delete + revalidation runs in the background. If it
    // fails, un-hide so the user sees their data is still there.
    setLocallyDeletedIds((prev) => {
      const next = new Set(prev);
      next.add(rowId);
      return next;
    });
    startTransition(async () => {
      const ok = await deleteRow(rowId);
      if (ok) {
        router.refresh();
      } else {
        setLocallyDeletedIds((prev) => {
          const next = new Set(prev);
          next.delete(rowId);
          return next;
        });
      }
    });
  };

  const getSortIcon = (propertyId: string) => {
    if (!sort || sort.propertyId !== propertyId) return null;
    return sort.direction === "asc" ? (
      <ArrowUp className="h-3 w-3 text-primary" />
    ) : (
      <ArrowDown className="h-3 w-3 text-primary" />
    );
  };

  return (
    <div>
      {/* Toolbar: Filter & Sort buttons */}
      <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-border/40">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs gap-1.5 text-muted-foreground"
          onClick={addFilter}
        >
          <Filter className="h-3.5 w-3.5" />
          Filter
        </Button>
        {sort && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-xs gap-1.5 text-muted-foreground"
            onClick={() => {
              setSort(null);
              persistViewConfig({ sort: null });
              setPage(0);
            }}
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            Clear sort
          </Button>
        )}
        {/* Group by — only enabled when there's at least one
            groupable property (select/status/person/checkbox/date).
            Persists the choice on the view's config so it sticks. */}
        {groupableProps.length > 0 && (
          // EmbedSafeMenu (not Radix Select): a Radix Select grabs focus on
          // open, which inside the inline-DB embed (ProseMirror) blurs the
          // editor, scrolls to top, and remounts the table so the menu never
          // opens. The focus-safe menu opens on click without stealing editor
          // focus — same pattern as the column-header menu.
          <EmbedSafeMenu
            align="start"
            trigger={
              <button
                type="button"
                className="flex h-7 items-center gap-1.5 rounded px-2 text-xs text-muted-foreground hover:bg-muted/40 hover:text-foreground"
              >
                {groupByPropId
                  ? `Group by ${groupableProps.find((p) => p.id === groupByPropId)?.name ?? "…"}`
                  : "No grouping"}
                <span className="text-[10px] text-muted-foreground">▾</span>
              </button>
            }
          >
            <EmbedSafeMenuItem onSelect={() => handleGroupByChange("")}>
              No grouping
            </EmbedSafeMenuItem>
            {groupableProps.map((p) => (
              <EmbedSafeMenuItem
                key={p.id}
                onSelect={() => handleGroupByChange(p.id)}
              >
                Group by {p.name}
              </EmbedSafeMenuItem>
            ))}
          </EmbedSafeMenu>
        )}
        {filters.length > 0 && (
          <span className="text-xs text-muted-foreground/60 ml-1">
            {filteredRows.length} of {rows.length} rows
          </span>
        )}
      </div>

      {/* Active filters */}
      {showFilterBar && filters.length > 0 && (
        <div className="px-3 py-1.5 border-b border-border/40 space-y-1.5">
          {filters.map((filter, idx) => {
            const prop = filterableProps.find(
              (p) => p.id === filter.propertyId,
            );
            const operators = getOperatorsForType(prop?.type || "text");
            const needsValue = !["is_empty", "is_not_empty"].includes(
              filter.operator,
            );
            // Get select/status options for value dropdown
            const isSelectType =
              prop?.type === "select" ||
              prop?.type === "status" ||
              prop?.type === "multi_select";
            const selectOptions = isSelectType
              ? parsePropertyOptions(
                  properties.find((p) => p.id === filter.propertyId) ||
                    ({ options: null } as unknown as DatabaseProperty),
                )
              : [];

            return (
              <div key={idx} className="flex items-center gap-1.5 flex-wrap">
                {idx === 0 ? (
                  <span className="text-xs text-muted-foreground/60 w-12">
                    Where
                  </span>
                ) : (
                  // Clickable conjunction toggle on the SECOND row only
                  // (matches Notion). Subsequent rows show the same label
                  // because the conjunction is group-wide. Clicking
                  // toggles AND ↔ OR for the whole group.
                  <button
                    onClick={() => {
                      const next: "and" | "or" =
                        filterConjunction === "and" ? "or" : "and";
                      setFilterConjunction(next);
                      persistViewConfig({ filterConjunction: next });
                    }}
                    title={`Match ${
                      filterConjunction === "and" ? "all" : "any"
                    } — click to toggle`}
                    className="text-xs text-muted-foreground/60 w-12 text-left hover:text-foreground hover:underline transition-colors"
                  >
                    {filterConjunction === "or" ? "Or" : "And"}
                  </button>
                )}
                {/* Property selector */}
                <select
                  className="h-7 text-xs rounded border border-border/60 bg-background px-2"
                  value={filter.propertyId}
                  onChange={(e) =>
                    updateFilter(idx, { propertyId: e.target.value })
                  }
                >
                  {filterableProps.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {/* Operator selector */}
                <select
                  className="h-7 text-xs rounded border border-border/60 bg-background px-2"
                  value={filter.operator}
                  onChange={(e) =>
                    updateFilter(idx, { operator: e.target.value })
                  }
                >
                  {operators.map((op) => (
                    <option key={op.value} value={op.value}>
                      {op.label}
                    </option>
                  ))}
                </select>
                {/* Value input */}
                {needsValue &&
                  (isSelectType && selectOptions.length > 0 ? (
                    <select
                      className="h-7 text-xs rounded border border-border/60 bg-background px-2 min-w-[120px]"
                      value={filter.value}
                      onChange={(e) =>
                        updateFilter(idx, { value: e.target.value })
                      }
                    >
                      <option value="">Select...</option>
                      {selectOptions.map((opt) => (
                        <option key={opt.label} value={opt.label}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      className="h-7 text-xs w-[110px] sm:w-[150px]"
                      placeholder="Value..."
                      value={filter.value}
                      onChange={(e) =>
                        updateFilter(idx, { value: e.target.value })
                      }
                      type={
                        prop?.type === "number"
                          ? "number"
                          : prop?.type === "date"
                            ? "date"
                            : "text"
                      }
                    />
                  ))}
                <button
                  className="h-5 w-5 flex items-center justify-center rounded hover:bg-muted/50 text-muted-foreground/50 hover:text-muted-foreground"
                  onClick={() => removeFilter(idx)}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Guide: grouped by an option-less select/status → rows all fall into
          "(no value)". Tell the user to add options (informational; the table
          adds options from the column ⋯ menu, not a board-style flow). Cheap:
          one find over the small properties array, only while grouped. */}
      {(() => {
        if (!groupByPropId) return null;
        const gp = properties.find((p) => p.id === groupByPropId);
        if (!gp || (gp.type !== "select" && gp.type !== "status")) return null;
        if (parsePropertyOptions(gp).length > 0) return null;
        return (
          <OptionsGuide
            propName={gp.name}
            hint="Add options from the column’s ⋯ menu → Edit options — each becomes a group."
          />
        );
      })()}

      {/* Table — Notion-style: outer border, compact rows, gray header */}
      <DndContext
        sensors={rowDragSensors}
        collisionDetection={closestCenter}
        onDragEnd={handleRowDragEnd}
      >
      <div className="overflow-x-auto rounded-sm border border-border/40">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-border/40 bg-muted/30">
              {titleProp && (
                <th
                  className="text-left px-2 py-2 font-medium text-foreground/50 text-[11px] sticky left-0 bg-muted/30 min-w-[180px] sm:min-w-[260px] cursor-pointer hover:bg-muted/50 transition-colors"
                  onClick={() => toggleSort("title")}
                >
                  <div className="flex items-center gap-1.5">
                    <PropertyIcon
                      type="title"
                      className="h-3.5 w-3.5 shrink-0"
                    />
                    {titleProp.name}
                    {getSortIcon("title")}
                  </div>
                </th>
              )}
              {otherProps.map((prop) => (
                <th
                  key={prop.id}
                  className="text-left px-2 py-2 font-medium text-foreground/50 text-[11px] whitespace-nowrap min-w-[140px] border-l border-border/30 cursor-pointer hover:bg-muted/50 transition-colors"
                  onClick={() => toggleSort(prop.id)}
                >
                  <div className="flex items-center gap-1.5">
                    <ColumnHeaderMenu
                      property={prop}
                      properties={properties}
                      onDeleted={handleRefresh}
                    />
                    {getSortIcon(prop.id)}
                  </div>
                </th>
              ))}
              {databaseId && (
                <th className="border-l border-border/30 w-8">
                  <AddPropertyButton
                    databaseId={databaseId}
                    properties={properties}
                    onAdded={handleRefresh}
                  />
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            <SortableContext
              items={sortableIds}
              strategy={verticalListSortingStrategy}
            >
            {groupedRows
              ? groupedRows.flatMap((group) => {
                  const groupProp = properties.find(
                    (p) => p.id === groupByPropId,
                  );
                  const label = group.isNone
                    ? `(no ${groupProp?.name ?? "value"})`
                    : group.key;
                  const colCount =
                    (titleProp ? 1 : 0) +
                    otherProps.length +
                    (databaseId ? 1 : 0);
                  return [
                    <tr
                      key={`group-header-${group.key}`}
                      className="bg-muted/20 border-b border-border/30"
                    >
                      <td
                        colSpan={colCount}
                        className="px-2 py-1 text-[11px] font-medium text-foreground/60 sticky left-0"
                      >
                        <span className="inline-flex items-center gap-2">
                          <span>{label}</span>
                          <span className="text-muted-foreground/50">
                            {group.rows.length}
                          </span>
                        </span>
                      </td>
                    </tr>,
                    ...group.rows.map((row) => {
                      const rowValues = values[row.id] || {};
                      return (
                        <tr
                          key={row.id}
                          style={{
                            contentVisibility: "auto",
                            containIntrinsicSize: "auto 34px",
                          }}
                          className="border-b border-border/30 hover:bg-muted/20 transition-colors cursor-pointer group"
                          onClick={() =>
                            router.push(workspacePageHref(orgSlug, row))
                          }
                        >
                          {titleProp && (
                            <td className="px-2 py-1.5 sticky left-0 bg-background group-hover:bg-muted/20 transition-colors">
                              <div className="flex items-center gap-1.5">
                                <FileText className="h-4 w-4 text-muted-foreground/40 shrink-0" />
                                <span className="text-sm font-normal flex-1 truncate">
                                  {row.title ||
                                    (rowValues[titleProp.id] as string) ||
                                    "Untitled"}
                                </span>
                                <button
                                  className="h-5 w-5 flex items-center justify-center rounded text-muted-foreground/30 hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                                  onClick={(e) => handleDeleteRow(row.id, e)}
                                  title="Delete row"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                          {otherProps.map((prop) => (
                            <td
                              key={prop.id}
                              className="px-2 py-1.5 border-l border-border/30"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <EditableCell
                                property={prop}
                                value={rowValues[prop.id]}
                                rowId={row.id}
                                people={people}
                                relatedRowTitles={mergedRelatedTitles}
                                row={row}
                                orgId={orgId}
                                onSaved={handleRefresh}
                                rowValues={rowValues}
                                allProperties={properties}
                              />
                            </td>
                          ))}
                          {databaseId && (
                            <td className="border-l border-border/30" />
                          )}
                        </tr>
                      );
                    }),
                  ];
                })
              : paginatedRows.map((row) => {
                  const rowValues = values[row.id] || {};
                  return (
                    <SortableTr
                      key={row.id}
                      id={row.id}
                      style={{
                        contentVisibility: "auto",
                        containIntrinsicSize: "auto 34px",
                      }}
                      className="border-b border-border/30 hover:bg-muted/20 transition-colors cursor-pointer group"
                      onClick={() =>
                        router.push(workspacePageHref(orgSlug, row))
                      }
                    >
                      {({ setActivatorNodeRef, listeners, attributes }) => (
                        <>
                          {titleProp && (
                            <td className="px-2 py-1.5 sticky left-0 bg-background group-hover:bg-muted/20 transition-colors">
                              <div className="flex items-center gap-1.5">
                                <button
                                  ref={setActivatorNodeRef}
                                  {...listeners}
                                  {...attributes}
                                  onClick={(e) => e.stopPropagation()}
                                  className="h-4 w-3 flex items-center justify-center text-muted-foreground/30 hover:text-foreground opacity-0 group-hover:opacity-100 transition-opacity cursor-grab active:cursor-grabbing shrink-0"
                                  aria-label="Drag to reorder"
                                  title="Drag to reorder"
                                >
                                  <DotsSixVertical className="h-3.5 w-3.5" />
                                </button>
                                <FileText className="h-4 w-4 text-muted-foreground/40 shrink-0" />
                                <span className="text-sm font-normal flex-1 truncate">
                                  {row.title ||
                                    (rowValues[titleProp.id] as string) ||
                                    "Untitled"}
                                </span>
                                <button
                                  className="h-5 w-5 flex items-center justify-center rounded text-muted-foreground/30 hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                                  onClick={(e) => handleDeleteRow(row.id, e)}
                                  title="Delete row"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                          {otherProps.map((prop) => (
                            <td
                              key={prop.id}
                              className="px-2 py-1.5 border-l border-border/30"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <EditableCell
                                property={prop}
                                value={rowValues[prop.id]}
                                rowId={row.id}
                                people={people}
                                relatedRowTitles={mergedRelatedTitles}
                                row={row}
                                onSaved={handleRefresh}
                                rowValues={rowValues}
                                allProperties={properties}
                              />
                            </td>
                          ))}
                          {databaseId && (
                            <td className="border-l border-border/30" />
                          )}
                        </>
                      )}
                    </SortableTr>
                  );
                })}
            </SortableContext>
          </tbody>
        </table>

        {/* Add row — Notion-style split button: when a default template
            exists, the main "New" creates from it directly (one click, no
            prompt) and the caret opens the picker for other templates / Empty.
            With no default, "New" itself opens the picker. */}
        {databaseId &&
          (() => {
            const onNewTemplate = () =>
              router.push(
                `/workspace/templates?database=${databaseId}`,
              );
            const defaultTpl = templates.find((t) => t.is_default);
            const picker = (triggerNode: React.ReactNode) => (
              <TemplatePicker
                templates={templates}
                onSelectBlank={handleAddRowBlank}
                onSelectTemplate={handleAddRowFromTemplate}
                onNewTemplate={onNewTemplate}
                trigger={triggerNode}
              />
            );
            if (defaultTpl) {
              return (
                <div className="flex items-stretch w-full">
                  <button
                    className="flex items-center gap-1.5 px-2 py-1.5 flex-1 text-left text-[13px] text-muted-foreground/40 hover:text-muted-foreground hover:bg-muted/20 transition-colors"
                    disabled={isPending}
                    onClick={() => handleAddRowFromTemplate(defaultTpl.id)}
                    title={`New from "${defaultTpl.name}"`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New
                  </button>
                  {picker(
                    <button
                      className="px-1.5 py-1.5 text-muted-foreground/40 hover:text-muted-foreground hover:bg-muted/20 transition-colors"
                      disabled={isPending}
                      aria-label="Choose a template"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>,
                  )}
                </div>
              );
            }
            return picker(
              <button
                className="flex items-center gap-1.5 px-2 py-1.5 w-full text-[13px] text-muted-foreground/40 hover:text-muted-foreground hover:bg-muted/20 transition-colors"
                disabled={isPending}
              >
                <Plus className="h-3.5 w-3.5" />
                New
              </button>,
            );
          })()}

        {paginatedRows.length === 0 && (
          <div className="text-center py-10 text-sm text-muted-foreground/50">
            {filters.length > 0 ? "No rows match your filters" : "No rows yet"}
          </div>
        )}
      </div>
      </DndContext>

      {/* Pagination — hidden when grouping is active so users see
          every bucket without paging through them. */}
      {!groupedRows && totalPages > 1 && (
        <div className="flex items-center justify-between px-3 py-2 border-t border-border/40 text-xs text-muted-foreground">
          <span>
            {page * PAGE_SIZE + 1}-
            {Math.min((page + 1) * PAGE_SIZE, sortedRows.length)} of{" "}
            {sortedRows.length}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="px-2">
              {page + 1} / {totalPages}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              disabled={page >= totalPages - 1}
              onClick={() => setPage((p) => p + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
