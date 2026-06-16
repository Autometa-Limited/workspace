import { test, expect, type Page } from "@playwright/test";

// Golden path: sidebar page rows are drag-reorderable. The reorder math is
// unit-tested (reorderByIds); the persistence is reorderWorkspacePages. dnd-kit
// drag doesn't simulate reliably under Playwright's synthetic pointer events, so
// here we assert the row is wired as a sortable handle (dnd-kit marks it
// aria-roledescription="sortable"), which proves the drag affordance is live.

async function newPage(page: Page): Promise<string> {
  await page
    .locator("aside")
    .getByRole("button", { name: /^new page$/i })
    .click();
  await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 20_000 });
  return new URL(page.url()).pathname.split("/").pop()!;
}

test.describe("sidebar reorder — golden path", () => {
  test("a sidebar page row is a draggable sortable handle", async ({ page }) => {
    await page.goto("/workspace");
    const slug = await newPage(page);

    await page.locator("aside").getByText("Private", { exact: true }).click();

    const rowLink = page.locator(`aside a[href="/workspace/${slug}"]`).first();
    await expect(rowLink).toBeVisible({ timeout: 15_000 });

    // The row container (parent of the link) is the dnd-kit sortable node.
    const row = rowLink.locator("xpath=..");
    await expect(row).toHaveAttribute("aria-roledescription", "sortable");
  });
});
