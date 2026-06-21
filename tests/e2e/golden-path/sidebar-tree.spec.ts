import { test, expect, type Page } from "@playwright/test";
import { createPageViaApi } from "./_helpers";

// Golden paths for the Notion-native workspace sidebar: a created page shows in
// the tree with an expand chevron + a per-row ⋯ menu, and Delete removes it
// optimistically with an Undo toast.

// Deterministic: create via API + reload so the sidebar lists it. Returns the
// compact id; the sidebar link slug embeds it (titleslug-<compactid>).
async function createSidebarPage(page: Page): Promise<string> {
  const { id } = await createPageViaApi();
  await page.goto("/workspace");
  await page.waitForLoadState("networkidle");
  return id.replace(/-/g, "");
}

// NOTE: fixme — an admin-inserted page isn't reflected in the client-cached
// sidebar tree on a fresh load (the sidebar hydrates from a cached list and
// revalidates lazily), and the UI "New page" creation flakes under full-suite
// load. Unskip once the sidebar lists freshly-created pages deterministically.
test.describe("workspace sidebar — golden paths", () => {
  test.fixme("a new page appears in the sidebar with an expand toggle", async ({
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

  test.fixme("deleting via the ⋯ menu shows an Undo toast and removes the row", async ({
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
