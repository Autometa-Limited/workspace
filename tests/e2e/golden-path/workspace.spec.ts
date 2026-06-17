import { test, expect } from "@playwright/test";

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
    // Templates / Import / Integrations / Trash were consolidated into a single
    // sidebar Settings menu — they live inside it, not as top-level rows.
    await page.getByRole("button", { name: "Settings" }).first().click();
    await expect(page.getByRole("menuitem", { name: /Templates/i })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: /Trash/i })).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: /Integrations/i }),
    ).toBeVisible();
    // OKR-only nav must never leak into the workspace.
    await expect(page.getByText("Migration")).toHaveCount(0);
  });

  test("creating a page opens the editor", async ({ page }) => {
    await page.goto("/workspace");
    await page
      .getByRole("button", { name: /^new page$/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 20_000 });
    await expect(
      page.locator(".ProseMirror, .bn-editor").first(),
    ).toBeVisible({ timeout: 20_000 });
  });

  test("creating a database opens its page", async ({ page }) => {
    await page.goto("/workspace");
    await page
      .getByRole("button", { name: /new database/i })
      .first()
      .click();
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
    // Open the first page card on the home.
    const firstCard = page.locator('a[href^="/workspace/"]').first();
    await firstCard.click();
    await expect(page).toHaveURL(/\/workspace\/.+/);
    await expect(
      page.locator(".ProseMirror, .bn-editor").first(),
    ).toBeVisible({ timeout: 20_000 });
  });
});
