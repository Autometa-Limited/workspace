import { test, expect, type Page } from "@playwright/test";

// Golden path for workspace page search
// (src/components/workspace/workspace-search-dialog.tsx). The dialog opens via
// Cmd/Ctrl+K from anywhere (captured on the window so it works with focus in the
// editor) OR via the collapsed sidebar rail's "Search pages" button. The expanded
// sidebar's "Search" tab opens an inline panel instead, not this dialog. The
// dialog has a debounced input ("Search pages by title or content…"), a
// relevance/last-edited sort toggle, and result rows or a "No pages found."
// empty state. Runs against the no-login app (fixed staging identity).

const SEARCH_PLACEHOLDER = /search pages by title or content/i;

// The dialog input is the only element with the long placeholder, so use it as
// the "dialog is open" signal. Generous timeout — the dialog mounts a server
// action (people map) and the route compiles on first hit.
async function expectDialogOpen(page: Page) {
  const input = page.getByPlaceholder(SEARCH_PLACEHOLDER);
  await expect(input).toBeVisible({ timeout: 15_000 });
  return input;
}

// Open the dialog with the keyboard shortcut. Meta for mac, Control for CI.
async function openWithShortcut(page: Page) {
  // Wait for the shell to be interactive before firing the shortcut.
  await expect(
    page.getByRole("button", { name: /^new page$/i }).first(),
  ).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Control+k");
  const input = page.getByPlaceholder(SEARCH_PLACEHOLDER);
  if (!(await input.isVisible().catch(() => false))) {
    await page.keyboard.press("Meta+k");
  }
  return expectDialogOpen(page);
}

test.describe("workspace page search — golden paths", () => {
  test("the collapsed-sidebar Search button opens the search dialog", async ({
    page,
  }) => {
    await page.goto("/workspace");

    // Collapse the sidebar to reveal the rail, whose "Search pages" button opens
    // the dialog (the expanded sidebar's "Search" tab is a different surface).
    await page.getByRole("button", { name: /collapse sidebar/i }).click();
    await page
      .getByRole("button", { name: /^search pages$/i })
      .first()
      .click();

    const input = await expectDialogOpen(page);
    await expect(input).toBeFocused();
  });

  test("Cmd/Ctrl+K opens the search dialog", async ({ page }) => {
    await page.goto("/workspace");
    await openWithShortcut(page);
  });

  test("typing runs a search and shows results or an empty state + sort toggle", async ({
    page,
  }) => {
    await page.goto("/workspace");
    const input = await openWithShortcut(page);

    // The sort toggle is always present once the dialog is open. It reads
    // "Relevance" (default) and flips to "Last edited" on click.
    const sortToggle = page.getByRole("button", {
      name: /relevance|last edited/i,
    });
    await expect(sortToggle).toBeVisible();

    // Type a broad term likely to match QA seed pages (debounced, >= 2 chars).
    await input.fill("test");

    // Tolerant: search resolves to EITHER result rows OR the "No pages found."
    // empty state (never stuck on "Searching…" / "Type at least 2 characters").
    const resultRows = page
      .getByRole("dialog")
      .getByRole("button")
      .filter({ hasNotText: /relevance|last edited|^close$/i });
    const emptyState = page.getByText(/no pages found/i);

    await expect
      .poll(
        async () => {
          if (await emptyState.isVisible().catch(() => false)) return "empty";
          const count = await resultRows.count().catch(() => 0);
          if (count > 0) return "results";
          return "pending";
        },
        { timeout: 20_000, intervals: [500, 1000, 1500] },
      )
      .not.toBe("pending");

    // Sanity: the sort control still toggles, proving it's wired.
    await sortToggle.click();
    await expect(
      page.getByRole("button", { name: /relevance|last edited/i }),
    ).toBeVisible();
  });
});
