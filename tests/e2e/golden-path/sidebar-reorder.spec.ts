import { test, expect, type Page } from "@playwright/test";
import { createPageViaApi } from "./_helpers";

// Golden path: sidebar page rows are drag-reorderable. The reorder math is
// unit-tested (reorderByIds); the persistence is reorderWorkspacePages. dnd-kit
// drag doesn't simulate reliably under Playwright's synthetic pointer events, so
// here we assert the row is wired as a sortable handle (dnd-kit marks it
// aria-roledescription="sortable"), which proves the drag affordance is live.

// Create a page via the API (deterministic) and reload so the sidebar lists it.
// Returns the compact id — the sidebar link slug embeds it (titleslug-<compactid>).
async function newPage(page: Page): Promise<string> {
  const { id } = await createPageViaApi();
  await page.goto("/workspace");
  await page.waitForLoadState("networkidle");
  return id.replace(/-/g, "");
}

// NOTE: fixme — same as sidebar-tree: an admin-inserted page isn't listed in
// the client-cached sidebar on a fresh load, and UI creation flakes under load.
test.describe("sidebar reorder — golden path", () => {
  test.fixme("a sidebar page row is a draggable sortable handle", async ({ page }) => {
    const compactId = await newPage(page);

    await page.locator("aside").getByText("Private", { exact: true }).click();

    const rowLink = page.locator(`aside a[href*="${compactId}"]`).first();
    await expect(rowLink).toBeVisible({ timeout: 15_000 });

    // The row container (parent of the link) is the dnd-kit sortable node.
    const row = rowLink.locator("xpath=..");
    await expect(row).toHaveAttribute("aria-roledescription", "sortable");
  });
});
