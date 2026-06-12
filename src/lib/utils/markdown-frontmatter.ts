/**
 * Minimal YAML frontmatter parser. Only handles the flat key:value
 * shape that markdown exports tend to use (title, icon, slug, tags).
 * Avoids pulling in a full YAML lib because we don't need anchors /
 * multi-doc / type tags / etc.
 *
 * Supports:
 *   ---
 *   title: My Page Title
 *   icon: 📄
 *   tags: [foo, bar, "baz qux"]
 *   page_type: page
 *   ---
 *
 * Returns null frontmatter when the input has no opening `---` on
 * the first non-empty line.
 */

export interface MarkdownFrontmatter {
  title?: string;
  icon?: string;
  page_type?: "page" | "database";
  // Forward-compatible: arbitrary string-keyed values from the
  // document for future use (UI surfaces, search keywords).
  [key: string]: unknown;
}

export interface ParsedMarkdown {
  frontmatter: MarkdownFrontmatter | null;
  body: string;
}

const FRONTMATTER_RE = /^---\s*\n([\s\S]*?)\n---\s*\n?/;

// Strips wrapping single or double quotes so users can write
// `title: "Hello: world"` to preserve the colon.
function unquote(s: string): string {
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    return s.slice(1, -1);
  }
  return s;
}

// Parses `[a, b, "c d"]` into a string array. Mirrors the most common
// front-matter array shape; multiline YAML lists aren't supported on
// purpose — keep the parser dumb but predictable.
function parseInlineArray(raw: string): string[] {
  const inner = raw.slice(1, -1).trim();
  if (!inner) return [];
  const out: string[] = [];
  let cur = "";
  let inQuote: '"' | "'" | null = null;
  for (const ch of inner) {
    if (inQuote) {
      if (ch === inQuote) {
        inQuote = null;
      } else {
        cur += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      continue;
    }
    if (ch === ",") {
      const trimmed = cur.trim();
      if (trimmed) out.push(trimmed);
      cur = "";
      continue;
    }
    cur += ch;
  }
  const tail = cur.trim();
  if (tail) out.push(tail);
  return out;
}

export function parseFrontmatter(source: string): ParsedMarkdown {
  const match = source.match(FRONTMATTER_RE);
  if (!match) return { frontmatter: null, body: source };

  const yaml = match[1];
  const body = source.slice(match[0].length);
  const frontmatter: MarkdownFrontmatter = {};
  for (const raw of yaml.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim();
    const valueRaw = line.slice(colon + 1).trim();
    if (!key) continue;
    if (valueRaw.startsWith("[") && valueRaw.endsWith("]")) {
      frontmatter[key] = parseInlineArray(valueRaw);
    } else if (valueRaw === "true" || valueRaw === "false") {
      frontmatter[key] = valueRaw === "true";
    } else if (/^-?\d+(\.\d+)?$/.test(valueRaw)) {
      frontmatter[key] = Number(valueRaw);
    } else {
      frontmatter[key] = unquote(valueRaw);
    }
  }
  return { frontmatter, body };
}
