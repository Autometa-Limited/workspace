import { test, expect, type Page } from "@playwright/test";

/**
 * Golden path for comment-anchor re-location.
 *
 * Bug: comment highlights store ABSOLUTE character offsets that were never
 * updated when surrounding text changed, so typing words BEFORE the anchored
 * phrase shifted the real text but left the offsets stale — the highlight
 * pointed at the wrong characters or vanished.
 *
 * Fix: at resolve time `rangeFromAnchor` re-locates the stored quoted_text
 * within the block (occurrence nearest the original offset). This spec proves
 * the real flow: create a comment on a phrase, then type words BEFORE it, and
 * assert the rendered highlight still covers the SAME original phrase.
 *
 * We assert against the live CSS Custom Highlight registry (CSS.highlights)
 * which is what paints the comment highlights — the union of every highlighted
 * Range's text must still contain the original phrase, and must NOT have
 * drifted onto neighbouring characters.
 */

const PHRASE = "brown fox";
const SENTENCE = `The quick ${PHRASE} jumps over the lazy dog`;
const PREPEND = "really ";

async function newPage(page: Page) {
  await page.goto("/workspace");
  await page
    .getByRole("button", { name: /^new page$/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 20_000 });
  await page.waitForTimeout(2000);
}

// Read back the text covered by every active comment highlight in the editor.
// Returns the array of highlighted strings (one per Range across all
// `comment-*` highlight groups). Empty when CSS Highlights are unsupported or
// nothing is highlighted yet.
async function highlightedTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const reg = (CSS as any).highlights as
      | Map<string, { values: () => Iterable<Range> } & Iterable<Range>>
      | undefined;
    if (!reg) return [];
    const out: string[] = [];
    for (const [name, hl] of reg.entries()) {
      if (!name.startsWith("comment-")) continue;
      for (const range of hl as Iterable<Range>) {
        const t = range.toString();
        if (t) out.push(t);
      }
    }
    return out;
  });
}

test.describe("comment anchor — survives edits around the anchored text", () => {
  test("highlight tracks the original phrase after text is inserted before it", async ({
    page,
  }) => {
    test.setTimeout(90_000);

    // CSS Custom Highlight API is required for persistent comment highlights.
    const supportsHighlights = await page.evaluate(
      () => typeof CSS !== "undefined" && "highlights" in CSS,
    );
    test.skip(
      !supportsHighlights,
      "CSS Custom Highlight API unsupported in this browser",
    );

    await newPage(page);

    const editor = page.locator("[contenteditable='true']").first();
    await editor.click();
    await page.keyboard.type(SENTENCE, { delay: 0 });
    await expect(
      page.locator(".ProseMirror, .bn-editor").first(),
    ).toContainText(SENTENCE, { timeout: 10_000 });

    // Select the phrase "brown fox" via a DOM Selection over the editor text
    // node (synthetic drag selection is flaky; a real Range is deterministic).
    const selected = await page.evaluate((phrase) => {
      const root =
        document.querySelector(".bn-editor") ||
        document.querySelector("[contenteditable='true']") ||
        document.querySelector(".ProseMirror");
      if (!root) return false;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const txt = node.textContent || "";
        const idx = txt.indexOf(phrase);
        if (idx !== -1) {
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + phrase.length);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
          return true;
        }
      }
      return false;
    }, PHRASE);
    expect(selected).toBe(true);

    // Trigger comment-on-selection. The app binds Ctrl/Cmd+J (KeyJ) globally
    // to capture the selection anchor and open the comments composer.
    await page.keyboard.press("Control+KeyJ");

    // The composer textarea should appear, pre-quoting the selection.
    const composer = page
      .locator("textarea")
      .filter({ hasText: "" })
      .last();
    await composer.waitFor({ state: "visible", timeout: 10_000 });
    await composer.click();
    await page.keyboard.type("anchoring on the fox", { delay: 0 });
    await page.keyboard.press("Control+Enter");

    // Wait for the comment to persist + the persistent highlight to paint.
    // useCommentHighlights schedules the first apply at ~800ms and a reapply
    // at ~2s; give it room plus server round-trip.
    await expect
      .poll(async () => (await highlightedTexts(page)).join("|"), {
        timeout: 20_000,
        intervals: [500, 1000, 1500],
      })
      .toContain(PHRASE);

    const before = await highlightedTexts(page);
    expect(before.some((t) => t.includes(PHRASE))).toBe(true);

    // Now type words BEFORE the anchored phrase. Insert "really " right
    // before "brown fox" (between "quick " and "brown") so the anchored
    // phrase shifts right by 7 chars without touching the phrase itself.
    // We click the editor and drive a real ProseMirror caret: click the
    // editor, collapse to the start of the doc with Ctrl+Home, then walk
    // the caret forward to just before "brown". A stale absolute offset
    // would now point at the wrong characters.
    await editor.click();
    await page.keyboard.press("Control+Home");
    // "The quick " = 10 chars → ArrowRight 10 times lands just before "brown".
    for (let i = 0; i < "The quick ".length; i++) {
      await page.keyboard.press("ArrowRight");
    }
    await page.keyboard.type(PREPEND, { delay: 30 });

    // Editor now contains the inserted text just before the phrase.
    await expect(
      page.locator(".ProseMirror, .bn-editor").first(),
    ).toContainText(`The quick ${PREPEND}${PHRASE} jumps`, { timeout: 10_000 });

    // The MutationObserver in useCommentHighlights reapplies highlights ~250ms
    // after DOM mutations settle. Assert the highlight STILL covers exactly
    // the original phrase and hasn't drifted onto neighbouring characters.
    await expect
      .poll(
        async () => {
          const texts = await highlightedTexts(page);
          // True only if some highlighted range is EXACTLY the phrase (not a
          // shifted window like "wn fox j" that a stale offset would produce).
          return texts.some((t) => t === PHRASE);
        },
        {
          timeout: 20_000,
          intervals: [500, 1000, 1500],
        },
      )
      .toBe(true);

    const after = await highlightedTexts(page);
    // The highlight must not have vanished, and must still be the phrase.
    expect(after.some((t) => t === PHRASE)).toBe(true);
  });
});
