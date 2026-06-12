/**
 * Workspace image index helpers.
 *
 * There is no dedicated "files" table — uploaded images live only as image
 * blocks. `workspace_blocks` rows of type 'image' carry the public URL (and
 * original filename) in their `properties` JSONB, so the org's images can be
 * enumerated with a single indexed query (org_id + type). This helper turns
 * those raw rows into a deduped, render-ready list for the "Reference an
 * image" picker.
 *
 * Pure function, no I/O — the server action does the query and hands the
 * rows here, which keeps the mapping unit-testable.
 */

export interface WorkspaceImage {
  url: string;
  name: string;
  createdAt: string;
}

interface RawImageRow {
  properties: unknown;
  created_at?: string | null;
}

/**
 * Map image-block rows (assumed already sorted newest-first) to a deduped
 * list of images. The same file can back many blocks across pages, so we
 * collapse by URL and keep the first (newest) occurrence's metadata.
 */
export function dedupeImageBlocks(
  rows: RawImageRow[],
  limit = 100,
): WorkspaceImage[] {
  const seen = new Set<string>();
  const out: WorkspaceImage[] = [];
  for (const row of rows) {
    const props = (row?.properties ?? null) as
      | { url?: unknown; name?: unknown }
      | null;
    const url = typeof props?.url === "string" ? props.url.trim() : "";
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const name =
      typeof props?.name === "string" && props.name.trim()
        ? props.name
        : "Untitled image";
    out.push({ url, name, createdAt: row.created_at ?? "" });
    if (out.length >= limit) break;
  }
  return out;
}
