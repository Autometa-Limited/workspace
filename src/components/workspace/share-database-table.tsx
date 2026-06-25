import type { DatabaseProperty } from "@/lib/actions/workspace";
import { parsePropertyOptions } from "./property-utils";

// Read-only database renderer for the PUBLIC share surface (no session, no
// editing). Server-renderable (no "use client") so it works both as the
// standalone shared-database view and for a database embedded inside a shared
// page. Shared between the share route and StaticBlocksPreview so there's one
// source of truth, not a hardcoded table in each.

export interface ShareDbRow {
  id: string;
  title: string | null;
  properties: Record<string, unknown> | null;
}

export interface EmbeddedShareDb {
  title: string;
  properties: DatabaseProperty[];
  rows: ShareDbRow[];
}

// Best-effort, read-only stringifier for a property value. Mirrors the CSV
// exporter's formatter for the common types.
export function formatShareValue(prop: DatabaseProperty, value: unknown): string {
  if (value == null || value === "") return "";
  switch (prop.type) {
    case "select":
    case "status": {
      const opts = parsePropertyOptions(prop);
      const str = String(value);
      return opts.find((o) => o.id === str || o.label === str)?.label ?? str;
    }
    case "multi_select": {
      const items = Array.isArray(value)
        ? value.map(String)
        : String(value)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
      const opts = parsePropertyOptions(prop);
      return items
        .map((id) => opts.find((o) => o.id === id || o.label === id)?.label ?? id)
        .join(", ");
    }
    case "date": {
      if (typeof value === "string") return value.slice(0, 10);
      if (typeof value === "object" && value && "start" in value) {
        const start = (value as { start?: unknown }).start;
        return typeof start === "string" ? start.slice(0, 10) : "";
      }
      return "";
    }
    case "checkbox":
      return value ? "✓" : "";
    default:
      return typeof value === "string" ? value : JSON.stringify(value);
  }
}

export function ShareDatabaseTable({
  properties,
  rows,
  title,
}: {
  properties: DatabaseProperty[];
  rows: ShareDbRow[];
  // Shown as a small heading above the table — used for an embedded database
  // (so the reader knows what the table is); omitted for the standalone share.
  title?: string;
}) {
  const titleProp = properties.find((p) => p.type === "title");
  const otherProps = properties.filter((p) => p.type !== "title");

  return (
    <div className="my-4">
      {title && (
        <div className="mb-2 text-base font-semibold text-foreground">
          {title}
        </div>
      )}
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">This database is empty.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left">
                <th className="px-3 py-2 font-medium">
                  {titleProp?.name ?? "Name"}
                </th>
                {otherProps.map((p) => (
                  <th
                    key={p.id}
                    className="px-3 py-2 font-medium whitespace-nowrap"
                  >
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const values = r.properties ?? {};
                return (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="px-3 py-2 font-medium">
                      {r.title || "Untitled"}
                    </td>
                    {otherProps.map((p) => (
                      <td
                        key={p.id}
                        className="px-3 py-2 text-muted-foreground align-top"
                      >
                        {formatShareValue(p, values[p.id] ?? values[p.name])}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
