import { test, expect } from "@playwright/test";
import { createDatabaseViaApi } from "./_helpers";

// Golden path: a database exposes switchable views. Create a functional database
// via the API, open its full page (no inline-embed Radix-dialog conflict), add a
// Board view via the Add-view dialog, and confirm a switchable Board view tab.

// NOTE: fixme — same blocker as database-search: an API-provisioned database
// page redirects to /workspace home instead of rendering its view toolbar, so
// the Add-view flow can't be reached headlessly yet.
test.describe("database views — add a Board view", () => {
  test.fixme("the Add-view dialog creates a switchable Board view", async ({
    page,
  }) => {
    const { id } = await createDatabaseViaApi();
    await page.goto(`/workspace/${id}`, { waitUntil: "domcontentloaded" });

    // Default Table view tab renders.
    await expect(
      page.getByRole("tab", { name: /table/i }).first(),
    ).toBeVisible({ timeout: 25_000 });

    // Toolbar "+" Add view → the Add View dialog.
    await page.getByRole("button", { name: "Add view" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByPlaceholder("View name").fill("Board");
    await dialog.getByRole("combobox").first().click();
    await page.getByRole("option", { name: /^board$/i }).click();
    await dialog.getByPlaceholder("View name").press("Enter");
    await expect(dialog).toBeHidden({ timeout: 10_000 });

    // A switchable "Board" view tab now exists in the toolbar.
    await expect(
      page.getByRole("tab", { name: /board/i }).first(),
    ).toBeVisible({ timeout: 10_000 });
  });
});
