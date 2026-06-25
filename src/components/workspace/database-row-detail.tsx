"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import {
  parseDateValue,
  formatDateValue,
  composeDateValue,
  toInputDate,
  toInputTime,
  fromInputs,
  type DatePropertyOptions,
} from "@/lib/utils/date-property";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  WorkspacePage,
  DatabaseProperty,
  DatabaseTemplate,
} from "@/lib/actions/workspace";
import {
  updateRowValue,
  getRelatedDatabaseRows,
  applySubpageTemplates,
  applyTemplateToRow,
  createDatabaseProperty,
  ensureSubpageTemplatesForRow,
} from "@/lib/actions/workspace";
import {
  createNotification,
  sendWorkspaceAlert,
} from "@/lib/workspace/notify";
import type { SimplePerson } from "@/lib/types/people";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useGlobalLoading } from "@/components/ui/global-loading-bar";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { FileCellEditor } from "./file-property-cell";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Users } from "@phosphor-icons/react/dist/csr/Users";
import { CalendarBlank as CalendarDays } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { CircleDashed as CircleDot } from "@phosphor-icons/react/dist/csr/CircleDashed";
import { TextT as Type } from "@phosphor-icons/react/dist/csr/TextT";
import { Hash } from "@phosphor-icons/react/dist/csr/Hash";
import { Link as Link2 } from "@phosphor-icons/react/dist/csr/Link";
import { Image } from "@phosphor-icons/react/dist/csr/Image";
import { List as LayoutList } from "@phosphor-icons/react/dist/csr/List";
import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { Calculator } from "@phosphor-icons/react/dist/csr/Calculator";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { CheckSquare } from "@phosphor-icons/react/dist/csr/CheckSquare";
import { Envelope } from "@phosphor-icons/react/dist/csr/Envelope";
import { Phone } from "@phosphor-icons/react/dist/csr/Phone";
import { Clock } from "@phosphor-icons/react/dist/csr/Clock";
import { UserCircle } from "@phosphor-icons/react/dist/csr/UserCircle";
import { Function as FunctionIcon } from "@phosphor-icons/react/dist/csr/Function";
import { cn } from "@/lib/utils";
import { normalizeExternalUrl } from "@/lib/utils/external-url";
import { evaluateFormula } from "@/lib/utils/formula-eval";
import {
  parsePropertyOptions,
  getStatusBadgeColor,
  isAutoPropertyType,
  isReadOnlyPropertyType,
  resolveAutoPropertyValue,
  type AutoPropertyType,
} from "./property-utils";
import { workspacePageHref } from "@/lib/utils/page-slug";
import {
  updatePageTitle,
  createPage,
  updatePageContentAfter,
} from "@/lib/actions/workspace";
import dynamic from "next/dynamic";
import { CommentsSidebar } from "./comments-sidebar";
import { useCommentHighlights } from "./comment-highlights";
import { BacklinksSection } from "./backlinks-section";

const BlockEditor = dynamic(
  () => import("./block-editor").then((m) => m.BlockEditor),
  { ssr: false, loading: () => <div className="p-6 animate-pulse h-32" /> },
);

// BlockEditor requires a CollaborativeRoom ancestor (BlockEditor calls
// useRoom() to bind its Yjs document to Liveblocks). Each row gets its
// own dedicated room so two users editing different rows of the same
// database never collide; two users editing the same row see each
// other's keystrokes live with CRDT-merged conflict resolution.
const CollaborativeRoomLazy = dynamic(
  () => import("./liveblocks-provider").then((m) => m.CollaborativeRoom),
  { ssr: false },
);

interface DatabaseRowDetailProps {
  page: WorkspacePage;
  properties: DatabaseProperty[];
  values: Record<string, unknown>;
  subpages: WorkspacePage[];
  people?: SimplePerson[];
  orgSlug: string;
  currentUserId?: string;
  currentUserName?: string;
  initialThreadsState?: string | null;
  commentCount?: number;
  templates?: DatabaseTemplate[];
  backlinks?: WorkspacePage[];
}

function PropertyIcon({
  type,
  className,
}: {
  type: string;
  className?: string;
}) {
  switch (type) {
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
      return <Link2 className={className} />;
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
      return <Type className={className} />;
  }
}

// ============================================================
// Add Property Button
// ============================================================

const PROPERTY_TYPES: { value: string; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "select", label: "Select" },
  { value: "status", label: "Status" },
  { value: "multi_select", label: "Multi-select" },
  { value: "date", label: "Date" },
  { value: "person", label: "Person" },
  { value: "checkbox", label: "Checkbox" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "url", label: "URL" },
  { value: "file", label: "File" },
  { value: "created_time", label: "Created time" },
  { value: "last_edited_time", label: "Last edited time" },
  { value: "created_by", label: "Created by" },
  { value: "last_edited_by", label: "Last edited by" },
];

function AddPropertyButton({
  databaseId,
  onCreated,
}: {
  databaseId: string;
  onCreated: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState("text");
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    const created = await createDatabaseProperty(databaseId, {
      name: name.trim(),
      type,
    });
    setSaving(false);
    if (created) {
      setName("");
      setType("text");
      setOpen(false);
      onCreated();
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="flex items-center gap-2 w-full py-2 px-2 rounded-md text-sm text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted/50 transition-colors">
          <Plus className="h-4 w-4" />
          <span>Add a property</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3 space-y-2" align="start">
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Name</label>
          <Input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Property name"
            className="h-8 text-sm"
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSave();
            }}
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Type</label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            {PROPERTY_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <Button
          onClick={handleSave}
          disabled={!name.trim() || saving}
          size="sm"
          className="w-full"
        >
          Add property
        </Button>
      </PopoverContent>
    </Popover>
  );
}

// ============================================================
// Editable Property Components
// ============================================================

function EditableSelect({
  property,
  value,
  rowId,
  onUpdate,
}: {
  property: DatabaseProperty;
  value: unknown;
  rowId: string;
  onUpdate: (propertyId: string, value: unknown) => void;
}) {
  const [open, setOpen] = useState(false);
  const opts = parsePropertyOptions(property);
  const current = value ? String(value) : null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="text-left hover:bg-muted/80 rounded px-1.5 py-0.5 -mx-1.5 -my-0.5 transition-colors min-h-[28px] flex items-center">
          {current ? (
            <Badge
              variant="outline"
              className={cn(
                "text-xs font-normal",
                getStatusBadgeColor(
                  opts.find((o) => o.label === current)?.color || "default",
                ),
              )}
            >
              {current}
            </Badge>
          ) : (
            <span className="text-muted-foreground/50 text-sm">Empty</span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-52 p-1" align="start">
        {opts.map((opt) => (
          <button
            key={opt.label}
            className={cn(
              "flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-muted transition-colors",
              current === opt.label && "bg-muted",
            )}
            onClick={() => {
              onUpdate(property.id, opt.label);
              setOpen(false);
            }}
          >
            <Badge
              variant="outline"
              className={cn(
                "text-xs font-normal",
                getStatusBadgeColor(opt.color),
              )}
            >
              {opt.label}
            </Badge>
            {current === opt.label && (
              <Check className="h-3.5 w-3.5 ml-auto text-primary" />
            )}
          </button>
        ))}
        {current && (
          <>
            <Separator className="my-1" />
            <button
              className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-muted text-muted-foreground transition-colors"
              onClick={() => {
                onUpdate(property.id, null);
                setOpen(false);
              }}
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

function EditableMultiSelect({
  property,
  value,
  rowId,
  onUpdate,
}: {
  property: DatabaseProperty;
  value: unknown;
  rowId: string;
  onUpdate: (propertyId: string, value: unknown) => void;
}) {
  const [open, setOpen] = useState(false);
  const opts = parsePropertyOptions(property);
  const selected: string[] = Array.isArray(value)
    ? value.map(String)
    : value
      ? String(value)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  const toggleOption = (label: string) => {
    const newSelected = selected.includes(label)
      ? selected.filter((s) => s !== label)
      : [...selected, label];
    onUpdate(property.id, newSelected.length > 0 ? newSelected : null);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="text-left hover:bg-muted/80 rounded px-1.5 py-0.5 -mx-1.5 -my-0.5 transition-colors min-h-[28px] flex items-center flex-wrap gap-1">
          {selected.length > 0 ? (
            selected.map((label) => {
              const opt = opts.find((o) => o.label === label);
              return (
                <Badge
                  key={label}
                  variant="outline"
                  className={cn(
                    "text-xs font-normal",
                    getStatusBadgeColor(opt?.color || "default"),
                  )}
                >
                  {label}
                </Badge>
              );
            })
          ) : (
            <span className="text-muted-foreground/50 text-sm">Empty</span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-52 p-1" align="start">
        {opts.map((opt) => {
          const isSelected = selected.includes(opt.label);
          return (
            <button
              key={opt.label}
              className={cn(
                "flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-muted transition-colors",
                isSelected && "bg-muted",
              )}
              onClick={() => toggleOption(opt.label)}
            >
              <Badge
                variant="outline"
                className={cn(
                  "text-xs font-normal",
                  getStatusBadgeColor(opt.color),
                )}
              >
                {opt.label}
              </Badge>
              {isSelected && (
                <Check className="h-3.5 w-3.5 ml-auto text-primary" />
              )}
            </button>
          );
        })}
        {selected.length > 0 && (
          <>
            <Separator className="my-1" />
            <button
              className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-muted text-muted-foreground transition-colors"
              onClick={() => {
                onUpdate(property.id, null);
                setOpen(false);
              }}
            >
              <X className="h-3.5 w-3.5" />
              Clear all
            </button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

function EditablePerson({
  property,
  value,
  rowId,
  people,
  orgSlug,
  pageTitle,
  currentUserId,
  currentUserName,
  orgId,
  onUpdate,
}: {
  property: DatabaseProperty;
  value: unknown;
  rowId: string;
  people: SimplePerson[];
  orgSlug: string;
  pageTitle: string;
  currentUserId?: string;
  currentUserName?: string;
  orgId: string;
  onUpdate: (
    propertyId: string,
    value: unknown,
    assignedPersonIds?: string[],
  ) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ids: string[] = Array.isArray(value)
    ? value
    : value
      ? [String(value)]
      : [];

  const filtered = people.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.email && p.email.toLowerCase().includes(search.toLowerCase())),
  );

  const togglePerson = (personId: string) => {
    const newIds = ids.includes(personId)
      ? ids.filter((id) => id !== personId)
      : [...ids, personId];
    const newlyAssigned = !ids.includes(personId) ? [personId] : undefined;
    onUpdate(property.id, newIds.length > 0 ? newIds : null, newlyAssigned);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="text-left hover:bg-muted/80 rounded px-1.5 py-0.5 -mx-1.5 -my-0.5 transition-colors min-h-[28px] flex items-center flex-wrap gap-1">
          {ids.length > 0 ? (
            ids.map((id) => {
              const person = people.find((p) => p.id === id);
              return (
                <Badge
                  key={id}
                  variant="secondary"
                  className="text-xs font-normal gap-1 pr-1"
                >
                  {person?.name || "Unknown"}
                  <span
                    role="button"
                    className="ml-0.5 hover:text-destructive cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePerson(id);
                    }}
                  >
                    ×
                  </span>
                </Badge>
              );
            })
          ) : (
            <span className="text-muted-foreground/50 text-sm">Empty</span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-1" align="start">
        <div className="p-1 pb-2">
          <Input
            placeholder="Search people..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 text-sm"
            autoFocus
          />
        </div>
        <div className="max-h-48 overflow-y-auto">
          {filtered.map((person) => {
            const selected = ids.includes(person.id);
            return (
              <button
                key={person.id}
                className={cn(
                  "flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-muted transition-colors",
                  selected && "bg-muted",
                )}
                onClick={() => togglePerson(person.id)}
              >
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-medium text-primary">
                  {person.name
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <span className="truncate">{person.name}</span>
                {selected && (
                  <Check className="h-3.5 w-3.5 ml-auto text-primary shrink-0" />
                )}
              </button>
            );
          })}
          {filtered.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-3">
              No people found
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function EditableDate({
  property,
  value,
  onUpdate,
}: {
  property: DatabaseProperty;
  value: unknown;
  onUpdate: (propertyId: string, value: unknown) => void;
}) {
  const propOpts = (property.options || {}) as DatePropertyOptions;
  const includeTime = !!propOpts.include_time;
  const includeEnd = !!propOpts.include_end;
  const tz = propOpts.timezone ?? null;
  const parsed = parseDateValue(value);
  const [open, setOpen] = useState(false);

  const display = formatDateValue(parsed, propOpts);

  const startDate = parsed ? toInputDate(parsed.start) : "";
  const startTime = parsed && includeTime ? toInputTime(parsed.start) : "";
  const endDate = parsed?.end ? toInputDate(parsed.end) : "";
  const endTime = parsed?.end && includeTime ? toInputTime(parsed.end) : "";

  const emit = (
    nextStartDate: string,
    nextStartTime: string,
    nextEndDate: string,
    nextEndTime: string,
  ) => {
    const startIso = fromInputs(
      nextStartDate,
      includeTime ? nextStartTime : null,
    );
    const endIso =
      includeEnd && nextEndDate
        ? fromInputs(nextEndDate, includeTime ? nextEndTime : null)
        : null;
    onUpdate(
      property.id,
      composeDateValue(startIso, {
        end: endIso,
        includeTime,
        timezone: tz,
      }),
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="text-left hover:bg-muted/80 rounded px-1.5 py-0.5 -mx-1.5 -my-0.5 transition-colors min-h-[28px] flex items-center">
          {display ? (
            <span className="text-sm tabular-nums">{display}</span>
          ) : (
            <span className="text-muted-foreground/50 text-sm">Empty</span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-3 space-y-2" align="start">
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={startDate}
            autoFocus
            className="bg-transparent border border-border rounded px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
            onChange={(e) => emit(e.target.value, startTime, endDate, endTime)}
          />
          {includeTime && (
            <input
              type="time"
              value={startTime}
              className="bg-transparent border border-border rounded px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
              onChange={(e) =>
                emit(startDate, e.target.value, endDate, endTime)
              }
            />
          )}
        </div>
        {includeEnd && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground w-8">End</span>
            <input
              type="date"
              value={endDate}
              className="bg-transparent border border-border rounded px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
              onChange={(e) =>
                emit(startDate, startTime, e.target.value, endTime)
              }
            />
            {includeTime && (
              <input
                type="time"
                value={endTime}
                className="bg-transparent border border-border rounded px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
                onChange={(e) =>
                  emit(startDate, startTime, endDate, e.target.value)
                }
              />
            )}
          </div>
        )}
        {(parsed || tz) && (
          <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
            <span>{tz ? `Timezone: ${tz}` : ""}</span>
            {parsed && (
              <button
                type="button"
                className="hover:text-foreground"
                onClick={() => {
                  onUpdate(property.id, null);
                  setOpen(false);
                }}
              >
                Clear
              </button>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

// Read-only rollup cell. Computation happens server-side in
// getDatabaseRows; this component just formats the result.
function RollupCell({
  property,
  value,
}: {
  property: DatabaseProperty;
  value: unknown;
}) {
  if (value === null || value === undefined) {
    return <span className="text-sm text-muted-foreground px-2">—</span>;
  }
  const opts = (property.options || {}) as Record<string, unknown>;
  const aggregation = String(opts.aggregation || "");
  const isPercent =
    aggregation === "percent_empty" || aggregation === "percent_not_empty";

  const formatNumber = (n: number) => {
    if (Number.isInteger(n)) return String(n);
    return n
      .toFixed(2)
      .replace(/\.?0+$/, "")
      .replace(/\.$/, "");
  };
  const formatScalar = (v: unknown): string => {
    if (v === null || v === undefined) return "";
    if (typeof v === "number" && Number.isFinite(v)) return formatNumber(v);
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
  };

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <span className="text-sm text-muted-foreground px-2">—</span>;
    }
    return (
      <div className="flex flex-wrap gap-1 px-2">
        {value.map((v, i) => (
          <Badge
            key={i}
            variant="outline"
            className="text-xs font-normal rounded-sm px-2"
          >
            {formatScalar(v)}
          </Badge>
        ))}
      </div>
    );
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return (
      <span className="text-sm tabular-nums text-muted-foreground px-2">
        {isPercent ? `${formatNumber(value)}%` : formatNumber(value)}
      </span>
    );
  }

  return (
    <span className="text-sm text-muted-foreground px-2">
      {formatScalar(value)}
    </span>
  );
}

function EditableText({
  property,
  value,
  onUpdate,
}: {
  property: DatabaseProperty;
  value: unknown;
  onUpdate: (propertyId: string, value: unknown) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value ? String(value) : "");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const save = () => {
    setEditing(false);
    onUpdate(property.id, text || null);
  };

  if (editing) {
    return (
      <Input
        ref={inputRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") {
            setText(value ? String(value) : "");
            setEditing(false);
          }
        }}
        className="h-7 text-sm -mx-1.5"
      />
    );
  }

  return (
    <button
      className="text-left hover:bg-muted/80 rounded px-1.5 py-0.5 -mx-1.5 -my-0.5 transition-colors min-h-[28px] flex items-center w-full"
      onClick={() => setEditing(true)}
    >
      {value ? (
        property.type === "url" ? (
          <a
            href={normalizeExternalUrl(value)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-primary hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {String(value)}
          </a>
        ) : property.type === "email" ? (
          <a
            href={`mailto:${String(value)}`}
            className="text-sm text-primary hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {String(value)}
          </a>
        ) : property.type === "phone" ? (
          <a
            href={`tel:${String(value).replace(/[^\d+]/g, "")}`}
            className="text-sm text-primary hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {String(value)}
          </a>
        ) : (
          <span className="text-sm">{String(value)}</span>
        )
      ) : (
        <span className="text-muted-foreground/50 text-sm">Empty</span>
      )}
    </button>
  );
}

// ============================================================
// Checkbox Cell — single click toggles
// ============================================================

function CheckboxCell({
  property,
  value,
  onUpdate,
}: {
  property: DatabaseProperty;
  value: unknown;
  rowId: string;
  onUpdate: (propertyId: string, value: unknown) => void;
}) {
  const checked = value === true || value === "true" || value === 1;
  return (
    <button
      className="hover:bg-muted/80 rounded px-1.5 py-0.5 -mx-1.5 -my-0.5 transition-colors min-h-[28px] flex items-center"
      onClick={() => onUpdate(property.id, !checked)}
      aria-checked={checked}
      role="checkbox"
    >
      <span
        className={cn(
          "inline-flex items-center justify-center w-4 h-4 rounded border",
          checked
            ? "bg-primary border-primary text-primary-foreground"
            : "border-muted-foreground/40",
        )}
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
    </button>
  );
}

// ============================================================
// Auto Property Cell — read-only, resolved from row metadata
// ============================================================

function AutoPropertyCell({
  property,
  row,
  people,
}: {
  property: DatabaseProperty;
  row: WorkspacePage;
  people: SimplePerson[];
}) {
  if (!isAutoPropertyType(property.type)) return null;
  const v = resolveAutoPropertyValue(property.type as AutoPropertyType, row);

  if (v === null) {
    return <span className="text-sm text-muted-foreground/60">—</span>;
  }

  if (
    property.type === "created_time" ||
    property.type === "last_edited_time"
  ) {
    const d = new Date(v);
    return (
      <span className="text-sm tabular-nums">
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

  // created_by / last_edited_by — v is a person UUID
  const person = people.find((p) => p.id === v);
  return (
    <span className="text-sm">
      {person?.name ?? (
        <span className="text-muted-foreground/60">Unknown</span>
      )}
    </span>
  );
}

// ============================================================
// Relation Editor
// ============================================================

function EditableRelation({
  property,
  value,
  onUpdate,
}: {
  property: DatabaseProperty;
  value: unknown;
  onUpdate: (propertyId: string, value: unknown) => void;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<{ id: string; title: string }[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  const selectedIds: string[] = Array.isArray(value) ? value : [];
  const opts = property.options as Record<string, unknown> | null;
  const relatedDbId = opts?.related_database_id as string;
  const relatedDbTitle = (opts?.related_database_title as string) || "Related";

  const handleOpen = async () => {
    setOpen(true);
    if (rows.length === 0 && relatedDbId) {
      setLoading(true);
      const data = await getRelatedDatabaseRows(relatedDbId);
      setRows(data);
      setLoading(false);
    }
  };

  const toggleRow = (rowId: string) => {
    const newIds = selectedIds.includes(rowId)
      ? selectedIds.filter((id) => id !== rowId)
      : [...selectedIds, rowId];
    onUpdate(property.id, newIds);
  };

  const filteredRows = search
    ? rows.filter((r) => r.title.toLowerCase().includes(search.toLowerCase()))
    : rows;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          onClick={handleOpen}
          className="w-full text-left px-2 py-1.5 rounded hover:bg-muted/50 transition-colors min-h-[32px]"
        >
          {selectedIds.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {selectedIds.map((id) => {
                const row = rows.find((r) => r.id === id);
                return (
                  <Badge
                    key={id}
                    variant="outline"
                    className="text-xs font-normal text-blue-600 dark:text-blue-400"
                  >
                    {row?.title || id.slice(0, 8)}
                  </Badge>
                );
              })}
            </div>
          ) : (
            <span className="text-muted-foreground/50 text-sm">Empty</span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-2" align="start">
        <p className="text-xs text-muted-foreground mb-2">{relatedDbTitle}</p>
        <Input
          placeholder="Search..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-7 text-sm mb-2"
          autoFocus
        />
        <div className="max-h-48 overflow-y-auto space-y-0.5">
          {loading ? (
            <p className="text-xs text-muted-foreground p-2">Loading...</p>
          ) : filteredRows.length === 0 ? (
            <p className="text-xs text-muted-foreground p-2">No rows found</p>
          ) : (
            filteredRows.map((row) => {
              const isSelected = selectedIds.includes(row.id);
              return (
                <button
                  key={row.id}
                  onClick={() => toggleRow(row.id)}
                  className={cn(
                    "w-full text-left px-2 py-1.5 rounded text-sm flex items-center gap-2 transition-colors",
                    isSelected
                      ? "bg-primary/10 text-primary"
                      : "hover:bg-muted",
                  )}
                >
                  {isSelected && <Check className="h-3 w-3 shrink-0" />}
                  <span className={isSelected ? "" : "ml-5"}>
                    {row.title || "Untitled"}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ============================================================
// Main Component
// ============================================================

export function DatabaseRowDetail({
  page,
  properties,
  values: initialValues,
  subpages,
  people,
  orgSlug,
  currentUserId,
  currentUserName,
  initialThreadsState,
  commentCount = 0,
  templates = [],
  backlinks = [],
}: DatabaseRowDetailProps) {
  const router = useRouter();
  const globalLoading = useGlobalLoading();
  const [values, setValues] = useState(initialValues);
  const [isPending, startTransition] = useTransition();
  const [title, setTitle] = useState(page.title);
  const [editingTitle, setEditingTitle] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);
  // Comment data lifted out of CommentsSidebar so the sidebar component
  // is pure UI (no fetching, no editor-highlight side effects). The
  // hook is the single source of truth for both inline (this file) and
  // sidebar (workspace-page-client) renderings.
  const {
    comments: rowComments,
    setComments: setRowComments,
    invalidateInFlightLoad: invalidateRowCommentLoad,
    notifyCommentMutation: notifyRowCommentMutation,
  } = useCommentHighlights({ pageId: page.id });

  // Self-heal subpage templates on row open. Drift happens when a row
  // is imported / created already at a later stage / moved via API
  // — applySubpageTemplates only fires on UI-driven status changes,
  // so those rows never get their templates. ensureSubpageTemplatesForRow
  // is idempotent: no-op when state is already consistent, applies
  // (un-archive / create) when not. Fires once per mount.
  useEffect(() => {
    if (!page.id) return;
    let cancelled = false;
    (async () => {
      const changed = await ensureSubpageTemplatesForRow(page.id);
      if (changed && !cancelled) router.refresh();
    })();
    return () => {
      cancelled = true;
    };
    // page.id only — we explicitly don't refire on every value change
    // because applySubpageTemplates already handles the on-change path.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.id]);

  // URL slug hygiene: when the route segment was minted from a stale
  // title (e.g. the row was created Untitled and someone shared the link
  // before it was renamed), the address bar keeps showing
  // /workspace/untitled-<uuid> even though page.title is now "hello".
  // The route still resolves correctly because resolvePageId reads only
  // the trailing UUID, but the user sees a misleading "untitled" in
  // their address bar — and a refresh against that URL stays stuck on
  // the old slug. router.replace swaps the path without adding a
  // history entry so the back button still works.
  useEffect(() => {
    if (!page.id || !page.title) return;
    const canonical = workspacePageHref(orgSlug, {
      id: page.id,
      title: page.title,
    });
    if (typeof window === "undefined") return;
    const currentPath = window.location.pathname;
    if (currentPath !== canonical) {
      router.replace(canonical);
    }
    // Re-run whenever the title or page identity changes.
  }, [page.id, page.title, orgSlug, router]);

  // Auto-apply default template if page is empty AND the row's stage is
  // one that declares subpage_templates. Without the stage gate, opening
  // ANY empty row (a freshly-created Backlog ticket included) would
  // immediately bake the default template's body content
  // (Hook / Introduction / Main Content) into the row — content that the
  // template authors wired specifically to the Scripting stage. The user
  // would then see scripting-stage prose on a Backlog ticket with no way
  // to undo it, and dragging the row to Scripting later wouldn't change
  // anything because the row is no longer "empty".
  //
  // Gate: find the Stage-like property (the one carrying subpage_templates
  // on its options). If the row's current value for that property is a
  // key in subpage_templates, apply. Otherwise leave the row blank — the
  // user can either type their own content or move the row to a
  // template-bearing stage and the auto-apply re-fires on next open.
  useEffect(() => {
    const isEmpty =
      !page.content ||
      (Array.isArray(page.content) && page.content.length === 0);
    if (!isEmpty) return;
    const defaultTemplate = templates.find((t) => t.is_default);
    if (!defaultTemplate) return;

    // Locate the property whose options object carries subpage_templates.
    // The Pipeline DB's Stage property does. Rows whose database has no
    // such property are unchanged — auto-apply still fires unconditionally
    // (no stage = no gate to enforce).
    const stageProp = properties.find(
      (p) =>
        p.options &&
        typeof p.options === "object" &&
        (p.options as { subpage_templates?: unknown }).subpage_templates,
    );
    if (stageProp) {
      const currentStage = values[stageProp.id];
      const stageOptions = stageProp.options as {
        subpage_templates?: Record<string, unknown>;
        options?: Array<{ label?: unknown }>;
      };
      const subpageTemplates = stageOptions.subpage_templates ?? {};
      // Walk-back semantics: a stage is "template-bearing" if it
      // either has its own subpage_templates entry, or any earlier
      // stage does. Matches applySubpageTemplates (workspace.ts:4805)
      // so the Pipeline DB's "Scripting" templates stay active for
      // every later stage (To be Recorded, Review, Editing Phase,
      // Scheduled, Posted, Discarded) without needing to be re-listed.
      const stageLabels = (stageOptions.options ?? [])
        .map((o) => (typeof o?.label === "string" ? o.label : null))
        .filter((l): l is string => l !== null);
      const currentIdx =
        typeof currentStage === "string"
          ? stageLabels.indexOf(currentStage)
          : -1;
      let stageIsTemplateBearing = false;
      if (typeof currentStage === "string") {
        if (
          Object.prototype.hasOwnProperty.call(subpageTemplates, currentStage)
        ) {
          stageIsTemplateBearing = true;
        } else if (currentIdx >= 0) {
          for (let i = currentIdx - 1; i >= 0; i--) {
            if (
              Object.prototype.hasOwnProperty.call(
                subpageTemplates,
                stageLabels[i],
              )
            ) {
              stageIsTemplateBearing = true;
              break;
            }
          }
        }
      }
      if (!stageIsTemplateBearing) return;
    }

    startTransition(async () => {
      const ok = await applyTemplateToRow(page.id, defaultTemplate.id);
      if (ok) router.refresh();
    });
    // Run only once on mount — re-firing on values change would inject
    // the template the moment the user types into a property, which is
    // the opposite of what we want. The user moves stage → reopens row
    // (router refresh) → mount fires again with new values prop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const handleTitleSave = () => {
    setEditingTitle(false);
    const trimmed = title.trim() || "Untitled";
    setTitle(trimmed);
    if (trimmed !== page.title) {
      // Refresh the visible URL slug to reflect the new title. Notion-
      // style slugs encode the title before the trailing UUID, so the
      // route segment goes stale the moment a row is renamed —
      // `untitled-7c8a…` for a row now called "test e2e", which is the
      // exact regression Adil flagged. router.replace keeps the current
      // history entry (back-button still goes to the parent DB) while
      // swapping the path; the UUID suffix matches both old and new
      // slugs so any deep-link a teammate already saved still resolves.
      //
      // Persist FIRST, then swap the URL. Running router.replace in
      // parallel with the in-flight updatePageTitle was racing — the
      // replace's RSC fetch could land before the write committed and
      // re-render with the OLD title from the DB, while the new slug
      // was already in the address bar. Order matters here.
      const newHref = workspacePageHref(orgSlug, {
        id: page.id,
        title: trimmed,
      });
      startTransition(async () => {
        await globalLoading.withLoading(updatePageTitle(page.id, trimmed));
        router.replace(newHref);
      });
    }
  };

  const displayProps = properties.filter((p) => p.type !== "title");

  const handleUpdate = (
    propertyId: string,
    value: unknown,
    assignedPersonIds?: string[],
  ) => {
    // Optimistic update
    setValues((prev) => ({ ...prev, [propertyId]: value }));

    startTransition(async () => {
      const ok = await updateRowValue(page.id, propertyId, value);
      if (!ok) {
        // Revert on failure
        setValues(initialValues);
        return;
      }

      // Auto-create subpages from templates when select/status property changes
      const prop = properties.find((p) => p.id === propertyId);
      if (
        prop &&
        (prop.type === "select" || prop.type === "status") &&
        value &&
        typeof value === "string" &&
        page.parent_id
      ) {
        await applySubpageTemplates(page.id, page.parent_id, propertyId, value);
        router.refresh();
      }

      // Send notifications for newly assigned people
      if (assignedPersonIds && assignedPersonIds.length > 0 && currentUserId) {
        const notifyIds: string[] = [];
        const pageUrl = `https://v2okr.vercel.app/workspace/${page.id}`;
        for (const personId of assignedPersonIds) {
          if (personId !== currentUserId) {
            notifyIds.push(personId);
            await createNotification(
              personId,
              page.org_id,
              "workspace_assigned",
              `${currentUserName || "Someone"} assigned you in "${page.title}"`,
              undefined,
              workspacePageHref(orgSlug, page),
              {
                event: "assignment",
                actorName: currentUserName || "Someone",
                pageTitle: page.title || "a row",
                pageUrl,
              },
            );
          }
        }

        if (notifyIds.length > 0) {
          console.log("[assignment] calling sendWorkspaceAlert", {
            notifyIds,
            pageId: page.id,
            orgId: page.org_id,
          });
          sendWorkspaceAlert(
            page.org_id,
            "assignment",
            currentUserName || "Someone",
            notifyIds,
            page.title || "a row",
            pageUrl,
          ).catch((err) => console.error("sendWorkspaceAlert failed:", err));
        }
      }
    });
  };

  const renderEditableValue = (prop: DatabaseProperty) => {
    const val = values[prop.id];

    switch (prop.type) {
      case "select":
      case "status":
        return (
          <EditableSelect
            property={prop}
            value={val}
            rowId={page.id}
            onUpdate={handleUpdate}
          />
        );
      case "multi_select":
        return (
          <EditableMultiSelect
            property={prop}
            value={val}
            rowId={page.id}
            onUpdate={handleUpdate}
          />
        );
      case "person":
        return (
          <EditablePerson
            property={prop}
            value={val}
            rowId={page.id}
            people={people || []}
            orgSlug={orgSlug}
            pageTitle={page.title}
            currentUserId={currentUserId}
            currentUserName={currentUserName}
            orgId={page.org_id}
            onUpdate={handleUpdate}
          />
        );
      case "date":
        return (
          <EditableDate property={prop} value={val} onUpdate={handleUpdate} />
        );
      case "relation":
        return (
          <EditableRelation
            property={prop}
            value={val}
            onUpdate={handleUpdate}
          />
        );
      case "rollup":
        return <RollupCell property={prop} value={val} />;

      case "checkbox":
        return (
          <CheckboxCell
            property={prop}
            value={val}
            rowId={page.id}
            onUpdate={handleUpdate}
          />
        );

      case "file":
        return (
          <FileCellEditor
            value={val}
            pageId={page.id}
            onSave={(next) =>
              handleUpdate(prop.id, next.length === 0 ? null : next)
            }
          />
        );

      case "created_time":
      case "last_edited_time":
      case "created_by":
      case "last_edited_by":
        return (
          <AutoPropertyCell property={prop} row={page} people={people || []} />
        );

      case "formula": {
        // Notion-style formula: the expression lives on the property
        // (options.expression); evaluate per-row by resolving prop("Name")
        // against this row's stored values. Mirrors the table-view cell.
        const opts = (prop.options ?? {}) as Record<string, unknown>;
        const expression =
          typeof opts.expression === "string" ? opts.expression : "";
        if (!expression) {
          return (
            <span className="text-sm text-muted-foreground italic">
              (no formula)
            </span>
          );
        }
        const result = evaluateFormula(expression, {
          prop: (name) => {
            const target = properties.find((p) => p.name === name);
            if (!target) return null;
            return values[target.id] ?? null;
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
        if (out == null || out === "")
          return <span className="text-sm text-muted-foreground">—</span>;
        if (typeof out === "boolean")
          return <span className="text-sm">{out ? "✓" : "✗"}</span>;
        if (typeof out === "number")
          return (
            <span className="text-sm tabular-nums">
              {Number.isFinite(out) ? out : "—"}
            </span>
          );
        return <span className="text-sm">{String(out)}</span>;
      }

      case "file":
      case "files": {
        const items = Array.isArray(val) ? val : val ? [val] : [];
        const files = items
          .map((it) => {
            if (typeof it === "string") return { url: it, name: it };
            if (it && typeof it === "object") {
              const o = it as {
                url?: string;
                name?: string;
                mimeType?: string;
              };
              if (o.url)
                return {
                  url: o.url,
                  name: o.name || "",
                  mimeType: o.mimeType,
                };
            }
            return null;
          })
          .filter(
            (x): x is { url: string; name: string; mimeType?: string } => !!x,
          );
        if (files.length === 0) {
          return <span className="text-sm text-muted-foreground">—</span>;
        }
        return (
          <div className="flex flex-wrap gap-2">
            {files.map((f, i) => {
              const isImg =
                (f.mimeType && f.mimeType.startsWith("image/")) ||
                /\.(png|jpe?g|gif|webp|svg)(\?|#|$)/i.test(f.url);
              return isImg ? (
                <a
                  key={i}
                  href={f.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={f.url}
                    alt={f.name}
                    className="h-24 w-auto rounded border border-border object-contain"
                  />
                </a>
              ) : (
                <a
                  key={i}
                  href={f.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-primary hover:underline truncate max-w-[200px]"
                  onClick={(e) => e.stopPropagation()}
                >
                  {f.name || f.url}
                </a>
              );
            })}
          </div>
        );
      }

      // email and phone use the same EditableText input (default) but their
      // display variant in table-view renders as mailto:/tel: links. Inside
      // the row detail panel a plain text input is the right edit surface.
      default:
        return (
          <EditableText property={prop} value={val} onUpdate={handleUpdate} />
        );
    }
  };

  return (
    <div className="h-full flex">
      {/* Main content */}
      <div className="flex-1 min-w-0 overflow-auto">
        {/* Properties panel - centered */}
        <div className="max-w-3xl mx-auto py-6 px-8">
          {/* Editable title */}
          {editingTitle ? (
            <input
              ref={titleInputRef}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={handleTitleSave}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleTitleSave();
                if (e.key === "Escape") {
                  setTitle(page.title);
                  setEditingTitle(false);
                }
              }}
              autoFocus
              className="text-2xl font-bold w-full bg-transparent border-none outline-none mb-4 px-0"
            />
          ) : (
            <h1
              className="text-2xl font-bold mb-4 cursor-text hover:bg-muted/50 rounded px-1 -mx-1 py-0.5"
              onClick={() => setEditingTitle(true)}
            >
              {title}
            </h1>
          )}

          {/* Apply-template entry point removed from already-opened rows —
              Notion treats the template choice as a one-shot at row
              creation. Rows that are still blank (no content, no values)
              still get the Empty / template picker below, so users who
              started an empty row can pick a template from there. */}

          <div className="space-y-1">
            {displayProps.map((prop) => (
              <div
                key={prop.id}
                className="flex items-start gap-4 py-2 px-2 rounded-md hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-center gap-2 w-44 shrink-0 text-muted-foreground">
                  <PropertyIcon type={prop.type} className="h-4 w-4" />
                  <span className="text-sm truncate">{prop.name}</span>
                </div>
                <div className="flex-1 min-w-0 flex items-center gap-1 group/prop">
                  <div className="flex-1 min-w-0">
                    {renderEditableValue(prop)}
                  </div>
                  {values[prop.id] != null &&
                    values[prop.id] !== "" &&
                    (Array.isArray(values[prop.id])
                      ? (values[prop.id] as unknown[]).length > 0
                      : true) && (
                      <button
                        className="opacity-0 group-hover/prop:opacity-100 transition-opacity p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground shrink-0"
                        onClick={() => handleUpdate(prop.id, null)}
                        title="Clear value"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                </div>
              </div>
            ))}

            {/* + Add a property */}
            {page.parent_id && (
              <AddPropertyButton
                databaseId={page.parent_id}
                onCreated={() => router.refresh()}
              />
            )}
          </div>

          <Separator className="my-6" />

          {/* Inline comments — Notion-style: sit between the property
              block and the subpages list so users see/leave context
              comments before the document body. */}
          {currentUserId && (
            <div className="mt-2 mb-4">
              <h3 className="text-sm font-medium text-muted-foreground mb-2">
                Comments
              </h3>
              <CommentsSidebar
                pageId={page.id}
                pageTitle={page.title}
                currentUserId={currentUserId}
                currentUserName={currentUserName}
                orgId={page.org_id}
                orgSlug={orgSlug}
                people={people?.map((p) => ({ id: p.id, name: p.name }))}
                comments={rowComments}
                setComments={setRowComments}
                invalidateInFlightLoad={invalidateRowCommentLoad}
                notifyCommentMutation={notifyRowCommentMutation}
                inline
              />
            </div>
          )}

          {/* Leading BlockEditor — body content above the subpages
              list. Writes to page.content. */}
          <CollaborativeRoomLazy roomId={`workspace-row-${page.id}`}>
            <BlockEditor
              pageId={page.id}
              initialContent={
                page.content && Array.isArray(page.content)
                  ? (page.content as unknown[])
                  : undefined
              }
              initialThreadsState={initialThreadsState}
              currentUserId={currentUserId}
              currentUserName={currentUserName}
              people={people?.map((p) => ({ id: p.id, name: p.name }))}
              showComments={!!currentUserId}
              orgId={page.org_id}
              orgSlug={orgSlug}
              pageTitle={page.title}
            />
          </CollaborativeRoomLazy>

          {/* Subpages */}
          {subpages.length > 0 && (
            <div className="space-y-1.5 mt-4">
              {subpages.map((sub) => (
                <Link key={sub.id} href={workspacePageHref(orgSlug, sub)}>
                  <div className="flex items-center gap-2 px-2 py-2 rounded-md hover:bg-muted/50 transition-colors group">
                    <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className="text-sm font-medium">
                      {sub.title || "Untitled"}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
          {/* Notion-style "New page" subpage creator — optimistic id +
              instant navigation. Without this the click sat on the
              startTransition pending state for 200ms-2s before the URL
              changed, which read as a frozen click. */}
          <button
            onClick={() => {
              const newId = crypto.randomUUID();
              router.push(
                workspacePageHref(orgSlug, { id: newId, title: "Untitled" }),
              );
              // revalidatePath busts the server data cache; router.refresh
              // here flushes the client Router Cache so the parent row's
              // subpages list (and the sidebar) reconcile without a hard
              // reload when the insert lands.
              void createPage(
                page.id,
                "Untitled",
                "page",
                undefined,
                newId,
              ).then(() => router.refresh());
            }}
            className="flex items-center gap-2 px-2 py-2 mt-1 text-sm text-muted-foreground/50 hover:text-muted-foreground hover:bg-muted/40 rounded-md transition-colors w-full"
          >
            <Plus className="h-4 w-4" />
            New page
          </button>

          {/* Trailing BlockEditor — body content below the subpages
              list. Writes to page.content_after via updatePageContentAfter
              so the two editors keep independent save targets and the
              `-after` Liveblocks room keeps the Yjs documents separate. */}
          <div className="mt-2">
            <CollaborativeRoomLazy roomId={`workspace-row-${page.id}-after`}>
              <BlockEditor
                pageId={page.id}
                initialContent={
                  (page as unknown as { content_after?: unknown[] })
                    .content_after &&
                  Array.isArray(
                    (page as unknown as { content_after?: unknown[] })
                      .content_after,
                  )
                    ? (page as unknown as { content_after: unknown[] })
                        .content_after
                    : undefined
                }
                onSave={updatePageContentAfter}
                showComments={false}
                currentUserId={currentUserId}
                currentUserName={currentUserName}
                people={people?.map((p) => ({ id: p.id, name: p.name }))}
                orgId={page.org_id}
                orgSlug={orgSlug}
                pageTitle={page.title}
              />
            </CollaborativeRoomLazy>
          </div>

          <Separator className="my-6" />
        </div>

        {/* Template suggestions when content is empty — hidden if a default is auto-applying */}
        {templates.length > 0 &&
          !templates.some((t) => t.is_default) &&
          (!page.content ||
            (Array.isArray(page.content) && page.content.length === 0)) && (
            <div className="mb-4 space-y-1">
              <p className="text-sm text-muted-foreground mb-2">
                Press &apos;enter&apos; to continue with an empty page, or pick
                a template
              </p>
              <button
                className="flex items-center gap-2 w-full px-3 py-2 text-sm rounded-md hover:bg-muted/50 transition-colors text-left"
                onClick={() => router.refresh()}
              >
                <FileText className="h-4 w-4 text-muted-foreground" />
                <span>Empty</span>
              </button>
              {templates.map((t) => (
                <button
                  key={t.id}
                  className="flex items-center gap-2 w-full px-3 py-2 text-sm rounded-md hover:bg-muted/50 transition-colors text-left"
                  disabled={isPending}
                  onClick={() => {
                    startTransition(async () => {
                      const ok = await applyTemplateToRow(page.id, t.id);
                      if (ok) router.refresh();
                    });
                  }}
                >
                  <FileText className="h-4 w-4 text-muted-foreground" />
                  <span>{t.name}</span>
                  {t.is_default && (
                    <span className="text-[10px] text-muted-foreground/60 ml-auto">
                      default
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

        {/* The leading + trailing BlockEditors moved into the property
            column above so the row body reads top-down: title →
            properties → comments → leading editor → subpages → trailing
            editor → backlinks. */}

        <BacklinksSection backlinks={backlinks} orgSlug={orgSlug} />
      </div>
    </div>
  );
}
