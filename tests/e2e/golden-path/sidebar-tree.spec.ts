import { test, expect, type Page } from "@playwright/test";

// Golden paths for the Notion-native workspace sidebar: a created page shows in
// the tree with an expand chevron + a per-row ⋯ menu, and Delete removes it
// optimistically with an Undo toast.

async function createSidebarPage(page: Page): Promise<string> {
  await page.goto("/workspace");
  await page
    .locator("aside")
    .getByRole("button", { name: /^new page$/i })
    .click();
  await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 20_000 });
  const slug = new URL(page.url()).pathname.split("/").pop()!;
  return slug;
}

test.describe("workspace sidebar — golden paths", () => {
  test("a new page appears in the sidebar with an expand toggle", async ({
    page,
  }) => {
    const slug = await createSidebarPage(page);

    // Expand the Private group where parentless pages live.
    await page.locator("aside").getByText("Private", { exact: true }).click();

    const rowLink = page.locator(`aside a[href="/workspace/${slug}"]`).first();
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

    const rowLink = page.locator(`aside a[href="/workspace/${slug}"]`).first();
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
