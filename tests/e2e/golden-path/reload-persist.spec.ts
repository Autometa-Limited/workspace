import { test, expect } from "@playwright/test";
import { newBlankPage } from "./_helpers";

// Golden path: typed body content is autosaved and rehydrates from the server
// after a hard reload (validates the workspace_blocks read/write round-trip).

test.describe("editor persistence — golden path", () => {
  test("typed content survives a hard reload", async ({ page }) => {
    await newBlankPage(page);

    const body = `persist body ${Date.now()}`;
    const editor = page.locator("[contenteditable='true']").first();
    await editor.click();
    await page.keyboard.type(body, { delay: 10 });

    // BlockNote autosaves on a debounce; let it flush before reloading.
    await page.waitForTimeout(3000);

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(page.getByText(body).first()).toBeVisible({ timeout: 20_000 });
  });
});
