import { test, expect, type Page } from "@playwright/test";

// Golden path: sidebar page rows are drag-reorderable. The reorder math is
// unit-tested (reorderByIds); the persistence is reorderWorkspacePages. dnd-kit
// drag doesn't simulate reliably under Playwright's synthetic pointer events, so
// here we assert the row is wired as a sortable handle (dnd-kit marks it
// aria-roledescription="sortable"), which proves the drag affordance is live.

// Create via the sidebar "New page" button — only the createPage server action
// revalidates the (Next-cached) sidebar tree, so a direct DB insert never shows;
// the UI flow does. Navigation can no-op under load, so retry, then return the
// new page's compact id.
async function newPage(page: Page): Promise<string> {
  await page.goto("/workspace");
  await page.waitForLoadState("networkidle");
  for (let attempt = 0; attempt < 3; attempt++) {
    await page
      .locator("aside")
      .getByRole("button", { name: /^new page$/i })
      .first()
      .click();
    const priv = page.getByRole("menuitem", { name: /^private$/i });
    if (await priv.first().isVisible().catch(() => false)) {
      await priv.first().click();
    }
    const ok = await page
      .waitForURL(/\/workspace\/.+/, { timeout: 30_000 })
      .then(() => true)
      .catch(() => false);
    if (ok) {
      const m = page.url().match(/([0-9a-f]{32})/i);
      if (m) return m[1].toLowerCase();
    }
    await page.goto("/workspace");
    await page.waitForLoadState("networkidle");
  }
  throw new Error("newPage: New page did not navigate after retries");
}

test.describe("sidebar reorder — golden path", () => {
  test("a sidebar page row is a draggable sortable handle", async ({ page }) => {
    const compactId = await newPage(page);

    await page.locator("aside").getByText("Private", { exact: true }).click();

    const rowLink = page.locator(`aside a[href*="${compactId}"]`).first();
    await expect(rowLink).toBeVisible({ timeout: 15_000 });

    // The row container (parent of the link) is the dnd-kit sortable node.
    const row = rowLink.locator("xpath=..");
    await expect(row).toHaveAttribute("aria-roledescription", "sortable");
  });
});
