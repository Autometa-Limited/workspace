// Resolve a stray `.md` href in a BlockNote link to a workspace page.
//
// Why: imported markdown often arrives with relative `[Foo](Foo.md)`
// references. BlockNote stores those as plain link blocks with the
// href intact ("Foo.md") or — after the browser's URL parser gets
// involved during paste — as `http://Foo.md`, which renders as a
// broken external link. The Lead added markdowns that cross-reference
// each other (BASICS.md → "Production Basics", VOICEOVER_BASICS.md →
// "Voice Over Basics"), so we resolve at click time against the
// workspace's page list and route to the matched page instead of
// letting the browser 404 on a nonexistent host.
//
// Matching is intentionally fuzzy:
//   1. Strip protocol + path so "http://Foo.md" and "Foo.md" share a stem.
//   2. Strip the `.md` suffix.
//   3. Normalise to a comparable form: lowercase, replace underscores
//      and spaces with " ", collapse repeats.
//   4. Score each workspace page title by token overlap; pick the best
//      non-zero score.
//
// Heuristic by design — a missed match falls through to the regular
// hyperlink behaviour (browser handles it). A wrong match is the worst
// case; we bias toward EXACT stem hits before partial overlap, and
// require >= 1 token match so unrelated pages don't get pulled in.

export interface MarkdownLinkCandidate {
  id: string;
  title: string;
}

const MD_HREF_PATTERN = /(?:^|\/)([^/\s]+?)\.md(?:[?#]|$)/i;

/**
 * Returns the .md stem from a href if it looks like a markdown-file
 * reference. Examples:
 *   "http://BASICS.md"            -> "BASICS"
 *   "BASICS.md"                   -> "BASICS"
 *   "./docs/VOICEOVER_BASICS.md"  -> "VOICEOVER_BASICS"
 *   "https://example.com/x.md"    -> "x"
 *   "https://example.com/post"    -> null  (no .md)
 *   "mailto:foo@bar.com"          -> null
 */
export function extractMdStem(href: string | null | undefined): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (!trimmed) return null;
  // Skip the obviously-not-a-page protocols up front. Lets `http://X.md`
  // through (the broken paste shape we're targeting) but blocks mailto,
  // tel, javascript, data, etc.
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("mailto:") ||
    lower.startsWith("tel:") ||
    lower.startsWith("javascript:") ||
    lower.startsWith("data:")
  ) {
    return null;
  }
  const m = trimmed.match(MD_HREF_PATTERN);
  return m ? m[1] : null;
}

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/\.md$/i, "")
    .replace(/[_\-\s]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

/**
 * Find the best workspace page for an .md href. Returns null when no
 * page matches with non-zero token overlap.
 *
 * Tiered match (early-exits on the strongest tier that hits):
 *   1. Exact normalised match — stem tokens equal title tokens.
 *      "BASICS.md" → page titled "BASICS" or "BASICS.md".
 *   2. Concat match — stem joined-without-separators equals title joined.
 *      "VOICEOVER_BASICS.md" → page titled "Voice Over Basics"
 *      (handles the common UPPER_SNAKE filename → spaced title case
 *      where the underlying words are identical but the separators
 *      differ. Keyword overlap alone scores this tied with weaker
 *      partial matches like "Production Basics" via the shared
 *      "basics" token — too noisy without this tier).
 *   3. Token overlap — count of stem tokens present in title tokens.
 *      Ties: shorter title wins (prefers "Production Basics" over
 *      "Production Basics Advanced Edition" for stem "BASICS").
 */
export function resolveMdHrefToPage(
  href: string | null | undefined,
  pages: MarkdownLinkCandidate[] | undefined,
): MarkdownLinkCandidate | null {
  if (!pages || pages.length === 0) return null;
  const stem = extractMdStem(href);
  if (!stem) return null;
  const stemTokens = tokenize(stem);
  if (stemTokens.length === 0) return null;
  const stemNormalised = stemTokens.join(" ");
  const stemConcat = stemTokens.join("");
  const stemTokenSet = new Set(stemTokens);

  // Tier 1: exact normalised match.
  for (const p of pages) {
    const titleTokens = tokenize(p.title);
    if (titleTokens.join(" ") === stemNormalised) return p;
  }

  // Tier 2: separator-collapsed concat match.
  for (const p of pages) {
    const titleTokens = tokenize(p.title);
    if (titleTokens.join("") === stemConcat) return p;
  }

  // Tier 3: token overlap with shorter-title tiebreaker.
  let best: MarkdownLinkCandidate | null = null;
  let bestScore = 0;
  let bestTitleLen = Infinity;
  for (const p of pages) {
    const titleTokens = tokenize(p.title);
    const titleTokenSet = new Set(titleTokens);
    let score = 0;
    for (const t of stemTokenSet) if (titleTokenSet.has(t)) score++;
    if (score === 0) continue;
    if (
      score > bestScore ||
      (score === bestScore && p.title.length < bestTitleLen)
    ) {
      best = p;
      bestScore = score;
      bestTitleLen = p.title.length;
    }
  }
  return best;
}

// Minimal shape of the BlockNote inline / block tree we walk. We don't
// import the editor types here because this util is consumed from
// server actions (markdown-import) that mustn't pull in `@blocknote/*`.
interface InlineNode {
  type?: string;
  href?: string;
  content?: InlineNode[] | unknown;
  props?: Record<string, unknown>;
}

interface BlockNode {
  type?: string;
  content?: InlineNode[] | unknown;
  children?: BlockNode[];
}

/**
 * Walk a BlockNote block tree and replace inline `link` runs whose
 * href looks like a `.md` reference with a `pageMention` inline
 * pointing at the matching workspace page. Mutates input shallowly
 * (returns a new top-level array) and is a no-op for links that don't
 * resolve.
 *
 * Used at two seams:
 *   1. Markdown import — convert the raw `[Foo](Foo.md)` links into
 *      proper page references at write time so the resulting page is
 *      Notion-native, not a click-time fuzzy match.
 *   2. Editor paste/drop — when the user pastes markdown text into a
 *      live editor, this rewrites the inserted blocks before they
 *      hit Yjs / persist.
 */
export function rewriteMdLinksInBlocks<T extends BlockNode>(
  blocks: T[],
  pages: MarkdownLinkCandidate[] | undefined,
): { blocks: T[]; rewriteCount: number } {
  if (!pages || pages.length === 0) {
    return { blocks, rewriteCount: 0 };
  }
  let count = 0;
  const walkInline = (nodes: InlineNode[]): InlineNode[] => {
    const out: InlineNode[] = [];
    for (const n of nodes) {
      if (n && n.type === "link" && typeof n.href === "string") {
        const matched = resolveMdHrefToPage(n.href, pages);
        if (matched) {
          count++;
          out.push({
            type: "pageMention",
            props: {
              pageId: matched.id,
              pageTitle: matched.title,
              pageIcon: "",
            },
          });
          continue;
        }
      }
      out.push(n);
    }
    return out;
  };
  const walkBlock = (b: BlockNode): BlockNode => {
    const next: BlockNode = { ...b };
    if (Array.isArray(b.content)) {
      next.content = walkInline(b.content as InlineNode[]);
    }
    if (Array.isArray(b.children) && b.children.length > 0) {
      next.children = b.children.map(walkBlock);
    }
    return next;
  };
  const rewritten = blocks.map(walkBlock) as T[];
  return { blocks: rewritten, rewriteCount: count };
}
