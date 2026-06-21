import { test, expect } from "@playwright/test";
import { newBlankPage, setPageTitle } from "./_helpers";

// Golden path: delete a page from its header menu (soft delete → Trash), then
// restore it from the Trash view. Complements sidebar-tree.spec.ts, which
// covers the optimistic sidebar removal + Undo toast.

test.describe("trash — soft delete + restore", () => {
  test("header Delete sends a page to Trash, where Restore brings it back", async ({
    page,
  }) => {
    const title = `trash-${Date.now()}`;
    await newBlankPage(page);
    await setPageTitle(page, title);

    // Header "⋯" menu → Delete. The trigger has no accessible name; it's the
    // lone Radix menu trigger in the <header>.
    await page.locator('header button[aria-haspopup="menu"]').click();
    await page.getByRole("menuitem", { name: /^delete$/i }).click();

    // Soft delete navigates away; the archive commits async, and the Trash view
    // is a one-shot server fetch — re-navigate until our page shows up.
    // The innermost div that holds BOTH the title and a Restore button is the
    // row (.last() = deepest match; .first() would grab an outer container).
    const row = page
      .locator("div")
      .filter({ hasText: title })
      .filter({ has: page.getByRole("button", { name: /^restore$/i }) })
      .last();
    await expect(async () => {
      await page.goto("/workspace/trash");
      await expect(
        page.getByRole("heading", { name: /^trash$/i }),
      ).toBeVisible();
      await expect(row).toBeVisible({ timeout: 4000 });
    }).toPass({ timeout: 30_000 });

    // The title is unique, so exactly one row matches; click its Restore.
    await row.getByRole("button", { name: /^restore$/i }).click();

    // Restored → the row leaves the Trash list.
    await expect(page.getByText(title)).toHaveCount(0, { timeout: 15_000 });
  });
});
