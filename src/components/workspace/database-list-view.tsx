"use client";

import { useRouter } from "next/navigation";
import type {
  WorkspacePage,
  DatabaseProperty,
  DatabaseView,
} from "@/lib/actions/workspace";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { RenderStoredIcon } from "./render-stored-icon";
import { Badge } from "@/components/ui/badge";
import {
  parsePropertyOptions,
  getStatusBadgeColor,
  isAutoPropertyType,
  resolveAutoPropertyValue,
  type AutoPropertyType,
} from "./property-utils";

interface DatabaseListViewProps {
  properties: DatabaseProperty[];
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
  view: DatabaseView;
  orgSlug: string;
}

// Renders a single property value as a compact inline element.
function ListPropertyChip({
  property,
  value,
  row,
}: {
  property: DatabaseProperty;
  value: unknown;
  row: WorkspacePage;
}) {
  const resolved = isAutoPropertyType(property.type as AutoPropertyType)
    ? resolveAutoPropertyValue(property.type as AutoPropertyType, row)
    : value;

  if (resolved == null || resolved === "" || resolved === false) return null;

  if (property.type === "status" || property.type === "select") {
    const options = parsePropertyOptions(property);
    const opt = options.find((o) => o.label === String(resolved));
    if (!opt) return <span className="text-xs text-muted-foreground">{String(resolved)}</span>;
    return (
      <Badge
        variant="secondary"
        className={`text-xs font-normal ${
          property.type === "status" ? getStatusBadgeColor(opt.color) : ""
        }`}
      >
        {opt.label}
      </Badge>
    );
  }

  if (property.type === "multi_select") {
    const vals = Array.isArray(resolved) ? resolved : [resolved];
    const options = parsePropertyOptions(property);
    return (
      <>
        {(vals as string[]).slice(0, 2).map((v) => {
          const opt = options.find((o) => o.label === v);
          return (
            <Badge key={v} variant="secondary" className="text-xs font-normal">
              {opt?.label ?? v}
            </Badge>
          );
        })}
      </>
    );
  }

  if (property.type === "checkbox") {
    return resolved ? (
      <span className="text-xs text-green-600 dark:text-green-400">✓ {property.name}</span>
    ) : null;
  }

  if (property.type === "date" && resolved) {
    const d = new Date(String(resolved));
    if (isNaN(d.getTime())) return null;
    return (
      <span className="text-xs text-muted-foreground">
        {d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
      </span>
    );
  }

  if (
    property.type === "created_time" ||
    property.type === "last_edited_time"
  ) {
    const d = new Date(String(resolved));
    if (isNaN(d.getTime())) return null;
    return (
      <span className="text-xs text-muted-foreground">
        {d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
      </span>
    );
  }

  if (property.type === "person") {
    const vals = Array.isArray(resolved) ? resolved : [resolved];
    return (
      <span className="text-xs text-muted-foreground">
        {(vals as string[]).slice(0, 2).join(", ")}
      </span>
    );
  }

  const str = String(resolved).trim();
  if (!str) return null;
  return (
    <span className="text-xs text-muted-foreground truncate max-w-[140px]">
      {str}
    </span>
  );
}

export function DatabaseListView({
  properties,
  rows,
  values,
  orgSlug,
}: DatabaseListViewProps) {
  const router = useRouter();

  const titleProp = properties.find((p) => p.type === "title");

  // Show up to 4 non-title, non-auto properties as inline chips.
  const sideProps = properties
    .filter(
      (p) =>
        p.type !== "title" &&
        p.type !== "rollup" &&
        !isAutoPropertyType(p.type as AutoPropertyType),
    )
    .slice(0, 4);

  if (rows.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-sm text-muted-foreground">
        No rows — add one from the toolbar above.
      </div>
    );
  }

  return (
    <div className="rounded-sm border border-border/40 overflow-hidden divide-y divide-border/30">
      {rows.map((row) => {
        const rowVals = values[row.id] || {};
        const title =
          row.title ||
          (titleProp ? (rowVals[titleProp.id] as string) : "") ||
          "Untitled";

        return (
          <div
            key={row.id}
            className="flex items-center gap-2 px-2 py-1.5 hover:bg-muted/20 cursor-pointer transition-colors group"
            onClick={() => router.push(workspacePageHref(orgSlug, row))}
          >
            <span className="shrink-0 text-muted-foreground/40">
              {row.icon ? (
                <RenderStoredIcon value={row.icon} size={14} />
              ) : (
                <FileText className="h-[15px] w-[15px]" />
              )}
            </span>
            <span className="flex-1 text-sm truncate">{title}</span>
            <div className="flex items-center gap-2 shrink-0">
              {sideProps.map((prop) => (
                <ListPropertyChip
                  key={prop.id}
                  property={prop}
                  value={rowVals[prop.id]}
                  row={row}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
