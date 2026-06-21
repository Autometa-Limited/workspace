import { test, expect, type Page } from "@playwright/test";

// Golden paths for the Notion-native workspace sidebar: a created page shows in
// the tree with an expand chevron + a per-row ⋯ menu, and Delete removes it
// optimistically with an Undo toast.

// Create via the sidebar "New page" button — only the createPage server action
// triggers revalidation, so a direct DB insert never appears in the (Next-
// cached) sidebar tree; the UI flow does. Navigation can no-op under load, so
// retry the click, then return the new page's compact id.
async function createSidebarPage(page: Page): Promise<string> {
  await page.goto("/workspace");
  await page.waitForLoadState("networkidle");
  for (let attempt = 0; attempt < 3; attempt++) {
    await page
      .locator("aside")
      .getByRole("button", { name: /^new page$/i })
      .first()
      .click();
    // When teamspaces exist the click opens a chooser — pick "Private".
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
  throw new Error("createSidebarPage: New page did not navigate after retries");
}

test.describe("workspace sidebar — golden paths", () => {
  test("a new page appears in the sidebar with an expand toggle", async ({
    page,
  }) => {
    const slug = await createSidebarPage(page);

    // Expand the Private group where parentless pages live.
    await page.locator("aside").getByText("Private", { exact: true }).click();

    const rowLink = page.locator(`aside a[href*="${slug}"]`).first();
    await expect(rowLink).toBeVisible({ timeout: 15_000 });

    // A page row carries an expand chevron (only pages nest).
    const row = rowLink.locator("xpath=..");
    await expect(
      row.getByRole("button", { name: /expand|collapse/i }),
    ).toBeVisible();
  });

  test("deleting via the ⋯ menu shows an Undo toast and removes the row", async ({
    page,
  }) => {
    const slug = await createSidebarPage(page);
    await page.locator("aside").getByText("Private", { exact: true }).click();

    const rowLink = page.locator(`aside a[href*="${slug}"]`).first();
    await expect(rowLink).toBeVisible({ timeout: 15_000 });

    const row = rowLink.locator("xpath=..");
    await rowLink.hover();
    await row.getByRole("button", { name: /page actions/i }).click();
    await page.getByRole("menuitem", { name: /delete/i }).click();

    // Notion-native: instant removal + an Undo toast.
    await expect(page.getByText(/moved to trash/i)).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByRole("button", { name: /^undo$/i })).toBeVisible();
    await expect(rowLink).toHaveCount(0, { timeout: 10_000 });
  });
});
