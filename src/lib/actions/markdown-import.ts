"use server";

/**
 * Server actions for importing markdown into the workspace. Wraps the
 * pure converter (markdownToBlockNote) + frontmatter parser around
 * the existing createPage / updatePageContent / updatePageIcon
 * mutators so we get free permission enforcement (canEditWorkspacePage)
 * and audit signals without reimplementing the insert path.
 *
 * Two flavours:
 *   importMarkdownAsPage  — one markdown blob → one page
 *   importMarkdownBulk    — multiple files in one call, best-effort,
 *                           returns per-file success / error map
 *
 * Both can target a parent page (nested), a teamspace root, or the
 * caller's Private section (parentId null + teamspaceId null).
 */

import {
  createPage,
  updatePageContent,
  updatePageIcon,
  getAllWorkspacePagesFlat,
  type WorkspacePage,
} from "./workspace";
import { markdownToBlockNote } from "@/lib/utils/markdown-to-blocknote";
import { parseFrontmatter } from "@/lib/utils/markdown-frontmatter";
import { rewriteMdLinksInBlocks } from "@/lib/utils/md-link-resolver";

export interface ImportMarkdownArgs {
  /** Raw markdown source. May include YAML frontmatter at the top. */
  markdown: string;
  /** Parent page id (nested under another page) or null. */
  parentId?: string | null;
  /** Teamspace root id when parentId is null. Mutually exclusive with
   *  a parent — parentId wins if both supplied (matches createPage). */
  teamspaceId?: string | null;
  /** Fallback title when neither frontmatter nor a leading H1 supply
   *  one. Defaults to "Untitled". The dialog passes the uploaded file
   *  name (sans .md) here so multi-file imports stay distinguishable. */
  fallbackTitle?: string;
}

export interface ImportMarkdownResult {
  ok: boolean;
  page?: WorkspacePage;
  error?: string;
}

// Extracts a title from the first H1 in the markdown body and strips
// that heading from the body so it doesn't render twice (once as the
// page title, once as a leading H1 inside the editor).
function pickTitleFromBody(body: string): { title: string | null; body: string } {
  const lines = body.split(/\r?\n/);
  // Skip leading blank lines so the H1 detection still fires when the
  // file starts with whitespace after the frontmatter close.
  let i = 0;
  while (i < lines.length && lines[i].trim() === "") i++;
  const first = lines[i] ?? "";
  const m = first.match(/^#\s+(.+?)\s*$/);
  if (!m) return { title: null, body };
  const remaining = [...lines.slice(0, i), ...lines.slice(i + 1)];
  return { title: m[1].trim(), body: remaining.join("\n") };
}

export async function importMarkdownAsPage(
  args: ImportMarkdownArgs,
): Promise<ImportMarkdownResult> {
  if (!args.markdown || !args.markdown.trim()) {
    return { ok: false, error: "Empty markdown" };
  }
  const { frontmatter, body } = parseFrontmatter(args.markdown);

  // Title resolution: frontmatter.title > leading H1 > fallbackTitle > "Untitled"
  const { title: h1Title, body: bodyWithoutH1 } = pickTitleFromBody(body);
  const fmTitle =
    typeof frontmatter?.title === "string" ? frontmatter.title.trim() : "";
  const title =
    fmTitle || h1Title || args.fallbackTitle?.trim() || "Untitled";

  const blocks = markdownToBlockNote(bodyWithoutH1);

  // Hand off to the existing insert path. createPage handles parent-
  // org inheritance, teamspace assignment, and the canEditWorkspacePage
  // gate on the parent (when parentId is set).
  const page = await createPage(
    args.parentId ?? null,
    title,
    "page",
    args.teamspaceId ?? null,
  );
  if (!page) {
    return {
      ok: false,
      error: "Could not create page (likely a permission or org-scope issue)",
    };
  }

  // Resolve `[Foo](Foo.md)` cross-references to `pageMention` inlines
  // pointing at existing workspace pages in the same org. The markdown
  // converter emits these as plain `link` runs; without this step they
  // render as dead hyperlinks (`http://Foo.md`). We only rewrite the
  // links we can match to a real page — unmatched links fall through
  // as regular links (and the editor's click-time .md resolver still
  // handles them on best-effort fuzzy match).
  let finalBlocks = blocks;
  try {
    const orgPages = await getAllWorkspacePagesFlat(page.org_id);
    const { blocks: rewritten, rewriteCount } = rewriteMdLinksInBlocks(
      blocks,
      orgPages.map((p) => ({ id: p.id, title: p.title })),
    );
    finalBlocks = rewritten;
    if (rewriteCount > 0) {
      console.log(
        `[importMarkdownAsPage] rewrote ${rewriteCount} .md link(s) → pageMention for page ${page.id}`,
      );
    }
  } catch (err) {
    // Resolution is a Notion-parity nice-to-have, not a correctness
    // requirement — fall back to the original blocks on any failure.
    console.warn(
      `[importMarkdownAsPage] md-link resolver failed for page ${page.id}; using raw blocks:`,
      err,
    );
  }

  // Persist body content. updatePageContent runs the same edit-gate
  // again, but since we just created the page the same caller is
  // guaranteed to pass.
  if (finalBlocks.length > 0) {
    const ok = await updatePageContent(page.id, finalBlocks);
    if (!ok) {
      console.warn(
        `[importMarkdownAsPage] content write rejected for ${page.id}; page exists but body is empty`,
      );
    }

    // The editor hydrates from a Liveblocks Yjs room, not page.content
    // directly. Without flushing, an empty room (e.g. spun up by an
    // optimistic prefetch) masks the body we just wrote — the imported text
    // "disappears". Deleting the room makes the next viewer cold-start-seed
    // from the DB content. The MCP markdown import already does this; the UI
    // import path was missing it.
    try {
      const { deleteLiveblocksRoomsForPage } = await import(
        "@/lib/workspace/liveblocks-rooms"
      );
      await deleteLiveblocksRoomsForPage(page.id, { skipIfActive: true });
    } catch (err) {
      console.warn(
        `[importMarkdownAsPage] room flush failed for ${page.id}:`,
        err,
      );
    }
  }

  // Optional icon from frontmatter. Accepts a raw emoji ("📄") or
  // BlockNote's stored-icon string. updatePageIcon is permissive
  // about format — it stores whatever the caller passes.
  if (typeof frontmatter?.icon === "string" && frontmatter.icon.trim()) {
    await updatePageIcon(page.id, frontmatter.icon.trim());
  }

  return { ok: true, page };
}

export interface BulkImportItem {
  /** Display name shown back in the result (usually the file name). */
  name: string;
  markdown: string;
}

export interface BulkImportResult {
  ok: number;
  failed: number;
  results: Array<{
    name: string;
    ok: boolean;
    page_id?: string;
    error?: string;
  }>;
}

export async function importMarkdownBulk(
  items: BulkImportItem[],
  parentId?: string | null,
  teamspaceId?: string | null,
): Promise<BulkImportResult> {
  const results: BulkImportResult["results"] = [];
  let ok = 0;
  let failed = 0;
  // Sequential on purpose: parallel server actions racing on cookie
  // reads still panic Turbopack (the same bug the Share dialog hit).
  // Imports of dozens of files take a few seconds; that's fine for
  // a one-shot bulk action.
  for (const item of items) {
    const res = await importMarkdownAsPage({
      markdown: item.markdown,
      parentId: parentId ?? null,
      teamspaceId: teamspaceId ?? null,
      fallbackTitle: item.name.replace(/\.md$/i, ""),
    });
    if (res.ok && res.page) {
      results.push({ name: item.name, ok: true, page_id: res.page.id });
      ok++;
    } else {
      results.push({
        name: item.name,
        ok: false,
        error: res.error ?? "Unknown error",
      });
      failed++;
    }
  }
  return { ok, failed, results };
}
