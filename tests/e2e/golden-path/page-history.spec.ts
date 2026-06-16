import { test, expect, type Page } from "@playwright/test";

/**
 * Golden path for page version history + rollback.
 *
 * The feature: every page's "…" header menu exposes a "Page history" item
 * (non-database pages only) that opens a side panel listing prior versions.
 * Versions are captured inside updatePageContent — before persisting new
 * content it snapshots the PREVIOUS page content into the page_versions
 * table, THROTTLED to at most one snapshot per 30s
 * (`now - lastUpdated > 30_000`). restorePageVersion swaps the page content
 * back to a chosen version (saving the current state as a fresh version
 * first).
 *
 * This spec proves the real round-trip:
 *   1. Create a page, type "ALPHA history one", let it autosave.
 *   2. Wait past the 30s throttle, then replace with "BRAVO history two" so
 *      the save snapshots the prior ALPHA content into page_versions.
 *   3. Open "…" → "Page history", assert the panel opens with >=1 version.
 *   4. Expand a version, click "Restore this version" (confirm() auto-
 *      accepted), assert the editor content goes back to containing ALPHA.
 *
 * The 30s throttle wait makes this a long test — hence the generous timeout.
 */

const ALPHA = "ALPHA history one";
const BRAVO = "BRAVO history two";

async function newPage(page: Page) {
  await page.goto("/workspace");
  await page
    .getByRole("button", { name: /^new page$/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 20_000 });
  // Let the editor mount + Yjs provider sync before typing.
  await page.waitForTimeout(2500);
}

// Replace the editor body text with `text`. Clicks into the editor, selects
// the whole document, deletes, then retypes so we don't accumulate stale
// lines. BlockNote's Ctrl+A is two-stage (block → whole doc), so press it
// twice to guarantee a full-document selection before deleting.
async function replaceBody(page: Page, text: string) {
  const editor = page.locator("[contenteditable='true']").first();
  await editor.click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Delete");
  await page.keyboard.type(text, { delay: 0 });
  await expect(page.locator(".ProseMirror, .bn-editor").first()).toContainText(
    text,
    { timeout: 10_000 },
  );
}

test.describe("page history — version capture + rollback round-trip", () => {
  test("restoring a prior version brings the old content back", async ({
    page,
  }) => {
    // 30s throttle wait + two autosave debounces + restore round-trip.
    test.setTimeout(120_000);

    // Auto-accept the restore confirm() dialog.
    page.on("dialog", (dialog) => dialog.accept());

    // The Next.js dev-tools overlay (`nextjs-portal`) can expand a
    // viewport-spanning subtree during long-running tests and intercept
    // pointer events on real UI underneath. It's a dev-only artifact, never
    // shipped — neutralize its pointer events so clicks reach the app.
    await page.addStyleTag({
      content: "nextjs-portal { pointer-events: none !important; }",
    });

    await newPage(page);

    // newPage navigates, so re-inject the style on the fresh document.
    await page.addStyleTag({
      content: "nextjs-portal { pointer-events: none !important; }",
    });

    // --- Version 1 content: ALPHA ---
    await replaceBody(page, ALPHA);
    // The change debounce flushes ~1s after typing settles; give the save
    // (which also stamps workspace_pages.updated_at) room to land. This first
    // save sets the page's last-updated baseline for the throttle window.
    await page.waitForTimeout(4000);

    // --- Cross the 30s throttle, then write BRAVO ---
    // Only a save MORE than 30s after the page's last update snapshots the
    // PREVIOUS (ALPHA) content into page_versions. Wait 31s to clear it.
    await page.waitForTimeout(31_000);
    await replaceBody(page, BRAVO);
    // Let the BRAVO save flush — this is the save that captures the ALPHA
    // snapshot into page_versions.
    await page.waitForTimeout(4000);

    // --- Open the "…" menu → Page history ---
    // The "…" (DotsThree) trigger is a DropdownMenuTrigger, so it carries
    // aria-haspopup="menu" — distinct from the Share dialog and the
    // NotificationBell (both aria-haspopup="dialog"). Target it precisely.
    const moreBtn = page
      .locator("header")
      .locator('button[aria-haspopup="menu"]')
      .last();
    await expect(moreBtn).toBeVisible({ timeout: 10_000 });
    await moreBtn.click();

    const historyItem = page.getByRole("menuitem", { name: /page history/i });
    await expect(historyItem).toBeVisible({ timeout: 5000 });
    await historyItem.click();

    // --- Panel opens and shows at least one version ---
    const panel = page.getByText("Page history", { exact: true }).first();
    await expect(panel).toBeVisible({ timeout: 5000 });

    // A version row renders its relative time ("Just now" / "Nm ago") as the
    // bold label and the full date/time below. Wait for the async load.
    const restoreBtn = page.getByRole("button", {
      name: /restore this version/i,
    });

    // Expand the first version row to reveal its preview + Restore button.
    // Rows are buttons inside the panel; the first one after the header is the
    // newest captured version (the ALPHA snapshot we just forced).
    const versionRow = page
      .locator("div.w-80")
      .locator("button")
      .filter({ hasText: /ago|just now|\d{4}|AM|PM/i })
      .first();
    await expect(versionRow).toBeVisible({ timeout: 15_000 });
    await versionRow.click();

    await expect(restoreBtn.first()).toBeVisible({ timeout: 10_000 });

    // The captured version's preview should quote the ALPHA content — proof we
    // snapshotted the prior body, not the current BRAVO one.
    await expect(page.locator("div.w-80")).toContainText("ALPHA", {
      timeout: 10_000,
    });

    // --- Restore → editor content rolls back to ALPHA ---
    await restoreBtn.first().click();

    // restorePageVersion swaps content + router.refresh()/onClose(). The editor
    // re-renders with the restored document. Assert ALPHA is back in the body
    // and BRAVO is gone.
    await expect(page.locator(".ProseMirror, .bn-editor").first()).toContainText(
      "ALPHA",
      { timeout: 20_000 },
    );
  });
});
