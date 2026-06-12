/**
 * Notion-style page slugs: `{title-slug}-{uuid-without-dashes}`.
 *
 * URL stays human-readable while the trailing 32-char hex suffix preserves
 * the underlying UUID. Title renames produce a new slug but the suffix keeps
 * older links resolvable.
 */

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMPACT_UUID_REGEX = /[a-f0-9]{32}$/i;

/** Canonicalise a title for URL use: "Content Pipeline" → "content-pipeline" */
export function toUrlSlug(title: string | null | undefined): string {
  const raw = (title ?? "").trim().toLowerCase();
  const cleaned = raw
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned || "untitled";
}

/** UUID → 32-char hex without dashes */
export function compactUuid(id: string): string {
  return id.replace(/-/g, "");
}

/** 32-char hex → UUID with dashes; returns null if invalid */
export function expandUuid(compact: string): string | null {
  if (!/^[a-f0-9]{32}$/i.test(compact)) return null;
  return (
    `${compact.slice(0, 8)}-${compact.slice(8, 12)}-${compact.slice(12, 16)}-` +
    `${compact.slice(16, 20)}-${compact.slice(20, 32)}`
  ).toLowerCase();
}

/** Build a URL slug for a page: "content-pipeline-a0000001000000000000000000000001" */
export function buildPageSlug(
  title: string | null | undefined,
  id: string,
): string {
  return `${toUrlSlug(title)}-${compactUuid(id)}`;
}

/**
 * Resolve a path segment into a workspace page UUID.
 *
 * Accepts either a full UUID (legacy/direct links) or a Notion-style slug
 * ending in a 32-char compact UUID. Returns null if neither format matches.
 */
export function resolvePageId(segment: string): string | null {
  if (UUID_REGEX.test(segment)) return segment.toLowerCase();
  const match = segment.match(COMPACT_UUID_REGEX);
  if (!match) return null;
  return expandUuid(match[0]);
}

/** Build a full workspace page URL for a given org */
export function workspacePageHref(
  orgSlug: string,
  page: { id: string; title?: string | null },
): string {
  return `/org/${orgSlug}/workspace/${buildPageSlug(page.title ?? null, page.id)}`;
}
