import { test, expect } from "@playwright/test";
import { newBlankPage, insertInlineDatabase } from "./_helpers";

// Golden path: an inline database exposes a views toolbar; adding a Board view
// via the "+" Add-view dialog produces a switchable Board view tab.

test.describe("database views — add a Board view", () => {
  test("the Add-view dialog creates a switchable Board view", async ({
    page,
  }) => {
    await newBlankPage(page);
    await insertInlineDatabase(page);

    // Toolbar "+" (title="Add view") → the Add View dialog.
    const addView = page.getByRole("button", { name: "Add view" });
    await addView.scrollIntoViewIfNeeded();
    await addView.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByPlaceholder("View name").fill("Board");
    // Radix select: open it and choose Board.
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
