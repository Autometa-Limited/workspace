/**
 * Heuristic: does this clipboard text look like Markdown SOURCE?
 *
 * The workspace paste handler (block-editor.tsx) uses this to decide
 * whether to parse pasted text into formatted BlockNote blocks
 * (headings, lists, **bold**, `code`, links, fences, tables…) instead
 * of dropping it in verbatim. It is intentionally a GATE, not a parser:
 * ordinary prose and rich-HTML pastes (which already carry their own
 * formatting) must fall through to BlockNote's default pipeline, so the
 * markers below are deliberately specific (a leading `#␠`, a `- ` at the
 * start of a line, a `[text](url)` pair) rather than loose.
 *
 * Pure function, no I/O — safe to import anywhere and unit-test directly.
 */
export function looksLikeMarkdown(text: string | null | undefined): boolean {
  if (!text) return false;
  return (
    /^#{1,6}\s/m.test(text) || // headings
    /^\s*[-*+]\s+\S/m.test(text) || // bullet list
    /^\s*\d+\.\s+\S/m.test(text) || // ordered list
    /^\s*>\s/m.test(text) || // blockquote
    /```/.test(text) || // fenced code
    /^\s*([-*_] *){3,}\s*$/m.test(text) || // horizontal rule
    /\[[^\]]+\]\([^)]+\)/.test(text) || // link
    /\*\*[^*\n]+\*\*/.test(text) || // bold
    /(^|[^`])`[^`\n]+`/.test(text) || // inline code
    /^\s*\|.+\|\s*$/m.test(text) // table row
  );
}
