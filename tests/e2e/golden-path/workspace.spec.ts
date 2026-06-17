import { test, expect, type Page } from "@playwright/test";

// Golden paths for the standalone workspace — the core flows a user walks
// through. Runs against the no-login app (fixed staging identity).

test.describe("workspace golden paths", () => {
  test("home loads with the hero + create actions", async ({ page }) => {
    await page.goto("/workspace");
    // Hero copy ("Your all-in-one workspace.") renders via the Display
    // component, not a semantic heading — match on text, not role.
    await expect(page.getByText(/all-in-one/i).first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: /new page/i }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /new database/i }).first(),
    ).toBeVisible();
  });

  test("the sidebar shows workspace nav under a Settings menu", async ({
    page,
  }) => {
    await page.goto("/workspace");
    await expect(page.getByText("Teamspaces").first()).toBeVisible();
    // Trash has its own top-level "Bin & Restore" entry (pulled out of Settings).
    await expect(
      page.getByRole("link", { name: /Bin & Restore/i }),
    ).toBeVisible();
    // Templates / Import / Integrations live inside the Settings menu.
    await page.getByRole("button", { name: "Settings" }).first().click();
    await expect(page.getByRole("menuitem", { name: /Templates/i })).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: /Integrations/i }),
    ).toBeVisible();
    // OKR-only nav must never leak into the workspace.
    await expect(page.getByText("Migration")).toHaveCount(0);
  });

  // "New page"/"New database" open a "create in…" picker when teamspaces
  // exist (Private + each teamspace); with none they create directly. Handle
  // both: click the control, then the "Private" menuitem if it appears.
  async function clickCreate(page: Page, label: RegExp) {
    await page.getByRole("button", { name: label }).first().click();
    const privateItem = page.getByRole("menuitem", { name: /^Private$/i });
    if (await privateItem.isVisible().catch(() => false)) {
      await privateItem.click();
    }
  }

  test("creating a page opens the editor", async ({ page }) => {
    await page.goto("/workspace");
    await clickCreate(page, /^new page$/i);
    await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 20_000 });
    await expect(
      page.locator(".ProseMirror, .bn-editor").first(),
    ).toBeVisible({ timeout: 20_000 });
  });

  test("creating a database opens its page", async ({ page }) => {
    await page.goto("/workspace");
    await clickCreate(page, /new database/i);
    await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 20_000 });
  });

  test("templates, trash and favorites routes load", async ({ page }) => {
    for (const path of [
      "/workspace/templates",
      "/workspace/trash",
      "/workspace/favorites",
    ]) {
      const res = await page.goto(path);
      expect(res?.status() ?? 500).toBeLessThan(400);
    }
  });

  test("opening an existing page renders the breadcrumb + editor", async ({
    page,
  }) => {
    await page.goto("/workspace");
    // Open the first page card in the home grid. Scope to <main> so we don't
    // accidentally match a sidebar link (favorites, Bin & Restore, etc.).
    const firstCard = page.locator('main a[href^="/workspace/"]').first();
    await firstCard.click();
    await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 20_000 });
    await expect(
      page.locator(".ProseMirror, .bn-editor").first(),
    ).toBeVisible({ timeout: 20_000 });
  });
});
