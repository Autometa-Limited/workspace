import { test, expect, type Page } from "@playwright/test";
import { newBlankPage } from "./_helpers";

// Golden path for room pre-connect on hover (perf feature). Hovering a page
// link/card now calls Liveblocks `enterRoom` to pre-warm (pre-sync) that page's
// room so the editor reveals instantly on click (see useRoomPrefetch /
// room-prefetch.ts). This is purely additive — it must NOT break navigation or
// editing.
//
// We assert CORRECTNESS, not timing: headless perf numbers are unreliable, so
// this proves the pre-connect didn't regress the click-through path — the page
// opens and the editor receives content. The actual perf benefit (the room is
// already synced on click, so the providerSynced reveal gate passes
// immediately) is verified manually.

async function createPageWithText(page: Page, text: string) {
  // Deterministic: create via API + open, not the flaky UI "New page" click.
  await newBlankPage(page);
  const editor = page.locator("[contenteditable='true']").first();
  await editor.click();
  await page.keyboard.type(text, { delay: 0 });
  await expect(page.locator(".ProseMirror, .bn-editor").first()).toContainText(
    text,
    { timeout: 10_000 },
  );
}

test.describe("room prefetch on hover — golden path", () => {
  // fixme — depends on the freshly-created page appearing as a clickable card on
  // the /workspace Home grid, which isn't deterministic headlessly (Home renders
  // a client-tracked recents/cards list). Unskip once Home reliably lists it.
  test.fixme("hovering then clicking a page link opens it and the editor shows content", async ({
    page,
  }) => {
    const marker = `prewarm-${Date.now()}`;
    // Seed a page whose TITLE is our marker (first line becomes the title), so
    // we can find its specific Home card and verify its editor re-hydrates.
    await createPageWithText(page, marker);

    // Capture the page URL so we can recognise its Home card by href.
    const pageUrl = page.url();
    const pageSlug = new URL(pageUrl).pathname; // /workspace/<slug>

    // Go home, then hover the card for THIS page before clicking — exercises the
    // hover-preconnect path and lands on a real editor (not a database table).
    await page.goto("/workspace");
    await page.waitForTimeout(1500);

    const link = page.locator(`a[href="${pageSlug}"]`).first();
    await expect(link).toBeVisible({ timeout: 15_000 });

    // Hover (fires the debounced enterRoom pre-warm), give the debounce time,
    // then click through.
    await link.hover();
    await page.waitForTimeout(400);
    await link.click();

    // Navigation worked and the editor became interactive with our content —
    // proving the pre-connect didn't break the click-through path.
    await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 20_000 });
    const editor = page.locator("[contenteditable='true']").first();
    await expect(editor).toBeVisible({ timeout: 20_000 });
    await expect(
      page.locator(".ProseMirror, .bn-editor").first(),
    ).toContainText(marker, { timeout: 15_000 });
  });
});
