import { test, expect, type Page } from "@playwright/test";

// Golden path for the database toolbar search, which now feeds a memoised
// filter → sort → search pipeline (filterSortSearchRows). This guards that
// the refactor kept the table view mounted and the search interaction working
// end-to-end. The pipeline's filtering/sorting/search logic itself is covered
// exhaustively by the unit suite (database-rows-pipeline.test.ts).

async function newDatabase(page: Page) {
  await page.goto("/workspace");
  await page
    .getByRole("button", { name: /new database/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 20_000 });
  await expect(page.locator("table thead th").first()).toBeVisible({
    timeout: 25_000,
  });
}

test.describe("database search — golden path", () => {
  test("opening search, typing and clearing keeps the table mounted", async ({
    page,
  }) => {
    await newDatabase(page);

    // Toggle the search box open.
    await page.getByTestId("db-search-toggle").click();
    const input = page.getByTestId("db-search-input");
    await expect(input).toBeVisible();

    // Typing a query must not crash or remount the table away.
    await input.fill("nonexistent-row-query-xyz");
    await expect(page.locator("table thead th").first()).toBeVisible();

    // Clearing returns to the full view, table still present.
    await input.fill("");
    await expect(page.locator("table thead th").first()).toBeVisible();
  });
});
