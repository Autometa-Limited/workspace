import { cookies } from "next/headers";
import Link from "next/link";
import { Lock } from "@phosphor-icons/react/dist/ssr/Lock";
import { LinkBreak } from "@phosphor-icons/react/dist/ssr/LinkBreak";
import { Clock } from "@phosphor-icons/react/dist/ssr/Clock";

import { createAdminClient } from "@/lib/supabase/server";
import { loadPageContentFromBlocks } from "@/lib/utils/blocks-to-content";
import { StaticBlocksPreview } from "@/components/workspace/static-blocks-preview";
import { RenderStoredIcon } from "@/components/workspace/render-stored-icon";
import { parsePropertyOptions } from "@/components/workspace/property-utils";
import type { DatabaseProperty } from "@/lib/actions/workspace";
import { getSharePageVersion } from "@/lib/actions/page-share-links";
import { SharePasswordForm } from "./share-password-form";
import { ShareLiveRefresh } from "./share-live-refresh";

// Public, no-sign-in page for a tokenised share link. The token (128 bits
// of entropy) is the only credential — this route never reads the viewer's
// session, so it must enforce expiry + password itself. Always dynamic: it
// reads cookies for the password-unlock gate.
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ token: string }>;
}

// Shared chrome for every terminal state (invalid / expired / page) so the
// public surface looks like one product, not a raw error screen.
function ShareShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="flex-1 w-full max-w-3xl mx-auto px-5 sm:px-8 py-10">
        {children}
      </div>
      <footer className="border-t py-4 text-center text-xs text-muted-foreground">
        Shared via{" "}
        <Link href="/" className="hover:text-foreground underline">
          Autometa Workspace
        </Link>
      </footer>
    </div>
  );
}

function MessageState({
  icon,
  title,
  detail,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
}) {
  return (
    <ShareShell>
      <div className="min-h-[50vh] flex flex-col items-center justify-center text-center gap-3">
        <div className="text-muted-foreground">{icon}</div>
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground max-w-sm">{detail}</p>
      </div>
    </ShareShell>
  );
}

// Best-effort, read-only stringifier for a property value. Mirrors the CSV
// exporter's formatter (which is module-private) for the common types.
function formatValue(prop: DatabaseProperty, value: unknown): string {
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

function PageHeader({
  icon,
  cover,
  title,
}: {
  icon: string | null;
  cover: string | null;
  title: string;
}) {
  return (
    <>
      {cover && (
        <div
          className="w-full h-44 rounded-lg mb-4"
          style={
            cover.startsWith("http")
              ? {
                  backgroundImage: `url(${cover})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }
              : { background: cover }
          }
        />
      )}
      <div className="flex items-start gap-3 mb-6">
        {icon && (
          <span className="shrink-0">
            <RenderStoredIcon value={icon} size={44} />
          </span>
        )}
        <h1 className="text-3xl font-bold leading-tight">
          {title || "Untitled"}
        </h1>
      </div>
    </>
  );
}

export default async function SharePage({ params }: PageProps) {
  const { token } = await params;
  const supabase = await createAdminClient();

  // 1. Resolve the token → share link.
  const { data: link } = await supabase
    .from("page_share_links")
    .select("page_id, access, expires_at, password_hash")
    .eq("token", token)
    .maybeSingle();

  if (!link) {
    return (
      <MessageState
        icon={<LinkBreak className="h-10 w-10" />}
        title="Link not available"
        detail="This share link is invalid or has been revoked by its owner."
      />
    );
  }

  // 2. Expiry gate.
  if (link.expires_at && new Date(link.expires_at as string).getTime() < Date.now()) {
    return (
      <MessageState
        icon={<Clock className="h-10 w-10" />}
        title="Link expired"
        detail="This share link has passed its expiry date. Ask the owner for a fresh link."
      />
    );
  }

  // 3. Password gate — render the unlock form unless the scoped cookie is set.
  if (link.password_hash) {
    const store = await cookies();
    const unlocked = store.get(`share_unlock_${token}`)?.value === "1";
    if (!unlocked) {
      return <SharePasswordForm token={token} />;
    }
  }

  // 4. Load the page itself (token is the authorization — no session check).
  const pageId = link.page_id as string;
  const { data: page } = await supabase
    .from("workspace_pages")
    .select("id, title, icon, cover_url, page_type, parent_id")
    .eq("id", pageId)
    .maybeSingle();

  if (!page) {
    return (
      <MessageState
        icon={<LinkBreak className="h-10 w-10" />}
        title="Page not found"
        detail="The page behind this link no longer exists."
      />
    );
  }

  const title = (page.title as string) ?? "Untitled";
  const icon = (page.icon as string | null) ?? null;
  const cover = (page.cover_url as string | null) ?? null;
  const pageType = page.page_type as "page" | "database" | "database_row";

  // Initial content version for the live-refresh poller — it soft-refreshes
  // this page when the owner's saved edits change the version.
  const version = await getSharePageVersion(token);
  const live = <ShareLiveRefresh token={token} initialVersion={version} />;

  // ── Database: read-only table of properties × rows. ──────────────────────
  if (pageType === "database") {
    const [propsResult, rowsResult] = await Promise.all([
      supabase
        .from("database_properties")
        .select("*")
        .eq("database_id", pageId)
        .order("position"),
      supabase
        .from("database_rows")
        .select("id, title, properties, position")
        .eq("database_id", pageId)
        .eq("is_archived", false)
        .order("position"),
    ]);
    const properties = (propsResult.data ?? []) as DatabaseProperty[];
    const rows = rowsResult.data ?? [];
    const titleProp = properties.find((p) => p.type === "title");
    const otherProps = properties.filter((p) => p.type !== "title");

    return (
      <ShareShell>
        {live}
        <PageHeader icon={icon} cover={cover} title={title} />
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
                    <th key={p.id} className="px-3 py-2 font-medium whitespace-nowrap">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const values = (r.properties as Record<string, unknown>) ?? {};
                  return (
                    <tr key={r.id as string} className="border-b last:border-0">
                      <td className="px-3 py-2 font-medium">
                        {(r.title as string) || "Untitled"}
                      </td>
                      {otherProps.map((p) => (
                        <td
                          key={p.id}
                          className="px-3 py-2 text-muted-foreground align-top"
                        >
                          {formatValue(p, values[p.id] ?? values[p.name])}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </ShareShell>
    );
  }

  // ── Regular page or database row: render the body blocks read-only. ──────
  const isRow = pageType === "database_row";
  const content = await loadPageContentFromBlocks(
    supabase,
    pageId,
    "main",
    isRow,
  );

  // For a shared database row, surface its property values above the body so
  // the page isn't just a bare title when the body is empty.
  let rowValueRows: { name: string; value: string }[] = [];
  if (isRow && page.parent_id) {
    const [propsResult, valuesResult] = await Promise.all([
      supabase
        .from("database_properties")
        .select("*")
        .eq("database_id", page.parent_id as string)
        .order("position"),
      supabase
        .from("database_rows")
        .select("properties")
        .eq("id", pageId)
        .maybeSingle(),
    ]);
    const properties = (propsResult.data ?? []) as DatabaseProperty[];
    const values =
      (valuesResult.data?.properties as Record<string, unknown>) ?? {};
    rowValueRows = properties
      .filter((p) => p.type !== "title")
      .map((p) => ({
        name: p.name,
        value: formatValue(p, values[p.id] ?? values[p.name]),
      }))
      .filter((r) => r.value !== "");
  }

  return (
    <ShareShell>
      {live}
      <PageHeader icon={icon} cover={cover} title={title} />
      {rowValueRows.length > 0 && (
        <dl className="mb-6 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-sm">
          {rowValueRows.map((r) => (
            <div key={r.name} className="contents">
              <dt className="text-muted-foreground py-1">{r.name}</dt>
              <dd className="py-1">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {content.length > 0 ? (
        // orgSlug intentionally omitted: a public viewer has no session, so
        // internal page-mention links would bounce to /login. StaticBlocksPreview
        // renders mentions as plain text when orgSlug is undefined.
        <div className="bn-static-preview-wrap text-[15px] leading-relaxed">
          <StaticBlocksPreview content={content} maxBlocks={100000} />
        </div>
      ) : (
        rowValueRows.length === 0 && (
          <p className="text-sm text-muted-foreground">
            This page has no content yet.
          </p>
        )
      )}
    </ShareShell>
  );
}
