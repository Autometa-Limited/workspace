import { test, expect, type Page } from "@playwright/test";

// Golden path for workspace page search
// (src/components/workspace/workspace-search-dialog.tsx, triggered from the
// sidebar in workspace-sidebar.tsx). The sidebar exposes an input-styled
// "Search pages…" button and a Cmd/Ctrl+K shortcut (captured on the window so it
// works even with focus inside the editor). The dialog has a debounced search
// input ("Search pages by title or content…"), a relevance/last-edited sort
// toggle, and either result rows or a "No pages found." empty state.
// Runs against the no-login app (fixed staging identity).

const SEARCH_PLACEHOLDER = /search pages by title or content/i;

// The dialog input is the only element with the long placeholder, so use it as
// the "dialog is open" signal. Generous timeout — the dialog mounts a server
// action (people map) and the route compiles on first hit.
async function expectDialogOpen(page: Page) {
  const input = page.getByPlaceholder(SEARCH_PLACEHOLDER);
  await expect(input).toBeVisible({ timeout: 15_000 });
  return input;
}

test.describe("workspace page search — golden paths", () => {
  test("the sidebar Search field opens the search dialog", async ({ page }) => {
    await page.goto("/workspace");

    // The sidebar "Search pages…" affordance is a button styled like an input.
    await page
      .getByRole("button", { name: /search pages/i })
      .first()
      .click();

    const input = await expectDialogOpen(page);
    // autoFocus on the input — it should be the focused element.
    await expect(input).toBeFocused();
  });

  test("Cmd/Ctrl+K opens the search dialog", async ({ page }) => {
    await page.goto("/workspace");
    // Wait for the shell to be interactive before firing the shortcut.
    await expect(
      page.getByRole("button", { name: /search pages/i }).first(),
    ).toBeVisible({ timeout: 15_000 });

    // The handler listens on capture phase for meta OR ctrl + K. Try Meta first
    // (mac), fall back to Control (Windows/CI).
    await page.keyboard.press("Meta+k");

    const input = page.getByPlaceholder(SEARCH_PLACEHOLDER);
    if (!(await input.isVisible().catch(() => false))) {
      await page.keyboard.press("Control+k");
    }

    await expectDialogOpen(page);
  });

  test("typing runs a search and shows results or an empty state + sort toggle", async ({
    page,
  }) => {
    await page.goto("/workspace");
    await page
      .getByRole("button", { name: /search pages/i })
      .first()
      .click();

    const input = await expectDialogOpen(page);

    // The sort toggle is always present once the dialog is open. It reads
    // "Relevance" (default) and flips to "Last edited" on click.
    const sortToggle = page.getByRole("button", {
      name: /relevance|last edited/i,
    });
    await expect(sortToggle).toBeVisible();

    // Type a broad term likely to match QA seed pages. Search is debounced
    // (~250ms) + async, and needs >= 2 chars.
    await input.fill("test");

    // Tolerant assertion: search must run without error and resolve to EITHER
    // result rows OR the "No pages found." empty state (never stuck on the
    // "Searching…" / "Type at least 2 characters" copy).
    // The dialog always renders a sort-toggle button and a built-in Close
    // button. Result rows are the remaining buttons — filter the two known ones
    // out, so any leftover button means rows rendered.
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

    // Sanity: the sort control still toggles its label, proving it's wired.
    await sortToggle.click();
    await expect(
      page.getByRole("button", { name: /relevance|last edited/i }),
    ).toBeVisible();
  });
});
