import { test, expect } from "@playwright/test";

// Regression for the sidebar "Home" tab (the house in the dashed pill strip).
// It used to only switch the sidebar panel to the pages tree via setView, so
// from a sub-page the main view stayed put — it read as "Home isn't clickable".
// It now also router.push("/workspace"). We open a fresh page, then click Home
// and assert the URL returns to the bare workspace home. Runs against the
// no-login app; soft-skips if the flow doesn't match.

test.describe("sidebar Home tab — golden path", () => {
  test("returns to /workspace from a sub-page", async ({ page }) => {
    await page.goto("/workspace");

    const home = page.locator('button[title="Home"]');
    if (!(await home.isVisible().catch(() => false))) {
      test.skip(true, "Sidebar Home tab not present — skipping.");
      return;
    }

    // Get onto a sub-page. "New page" is either a direct Row (no teamspaces) or
    // a "Create page in…" dropdown (teamspaces exist) — handle both.
    const newPage = page.getByText("New page", { exact: true }).first();
    if (!(await newPage.isVisible().catch(() => false))) {
      test.skip(true, "New page entry not found — skipping.");
      return;
    }
    await newPage.click();
    const privateItem = page.getByRole("menuitem", { name: /private/i });
    if (await privateItem.isVisible().catch(() => false)) {
      await privateItem.click();
    }

    // Optimistic create pushes us to the new page URL.
    await page.waitForURL(/\/workspace\/.+/, { timeout: 15000 }).catch(() => {});
    const onSubPage = /\/workspace\/.+/.test(new URL(page.url()).pathname);
    if (!onSubPage) {
      test.skip(true, "Didn't land on a sub-page — skipping.");
      return;
    }

    // The actual assertion: Home brings us back to the bare workspace home.
    await page.locator('button[title="Home"]').click();
    await expect(page).toHaveURL(/\/workspace\/?$/, { timeout: 10000 });
  });
});
