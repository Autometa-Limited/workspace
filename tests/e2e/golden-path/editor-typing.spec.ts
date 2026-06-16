import { test, expect, type Page } from "@playwright/test";

// Golden path for typing responsiveness. The block editor used to run two
// heavy callbacks on EVERY keystroke (a full document-tree walk to extract
// page mentions, and a full DOM scan to recompute the live-thread set). Those
// are now debounced. This spec guards that typing still works end-to-end —
// a rapid burst lands intact and the debounced mention-extraction still
// produces a page-mention card once the user pauses.

async function newPage(page: Page) {
  await page.goto("/workspace");
  await page
    .getByRole("button", { name: /^new page$/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 20_000 });
  await page.waitForTimeout(2000);
}

test.describe("editor typing — golden paths", () => {
  test("a rapid burst of typing lands intact", async ({ page }) => {
    await newPage(page);

    const editor = page.locator("[contenteditable='true']").first();
    await editor.click();

    const sentence =
      "The quick brown fox jumps over the lazy dog while typing fast";
    // No per-character delay — this is the burst the debounce must survive.
    await page.keyboard.type(sentence, { delay: 0 });

    await expect(page.locator(".ProseMirror, .bn-editor").first()).toContainText(
      sentence,
      { timeout: 10_000 },
    );
  });

  test("page-mention extraction still runs after a typing pause", async ({
    page,
  }) => {
    await newPage(page);

    const editor = page.locator("[contenteditable='true']").first();
    await editor.click();
    await page.keyboard.type("some text before the link ", { delay: 0 });

    // Insert a child page via the slash menu — extraction is debounced, so the
    // card should still appear shortly after typing settles.
    await page.keyboard.type("/", { delay: 25 });
    const menu = page
      .locator(".bn-suggestion-menu, [class*='suggestion']")
      .first();
    await menu.waitFor({ timeout: 5000 });
    await page.keyboard.type("page", { delay: 25 });
    await page.waitForTimeout(600);
    const option = page.getByText(/^Page$/).first();
    await option.click();

    const card = page
      .locator("[data-page-mention-id][data-standalone]")
      .first();
    await expect(card).toBeVisible({ timeout: 15_000 });
  });
});
