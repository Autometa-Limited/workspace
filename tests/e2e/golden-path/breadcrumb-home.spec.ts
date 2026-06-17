import { test, expect, type Page } from "@playwright/test";

// Golden path for the breadcrumb's "Workspace home" control. The workspace
// header (src/components/workspace/workspace-header.tsx) renders an always-
// available <a href="/workspace" aria-label="Workspace home"> at the start of
// the breadcrumb trail so there's a one-click route back to the home grid from
// any page. Runs against the no-login app (fixed staging identity).

// Create a fresh private page and land on its editor. "New page" may create
// directly (no teamspaces) or open a "create in…" menu offering "Private" /
// teamspaces — handle both.
async function createPrivatePage(page: Page) {
  await page.goto("/workspace");
  await page
    .getByRole("button", { name: /^new page$/i })
    .first()
    .click();

  const privateItem = page.getByRole("menuitem", { name: /^private$/i });
  if (
    await privateItem
      .first()
      .waitFor({ state: "visible", timeout: 6000 })
      .then(() => true)
      .catch(() => false)
  ) {
    await privateItem.first().click();
  }

  await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 20_000 });
}

// Land on an existing page's editor. Prefer opening an existing page from the
// home grid (the proven path — a freshly-created page can still be hydrating
// and swallow the first breadcrumb navigation). Fall back to creating one if
// the grid is empty.
async function openAPage(page: Page) {
  await page.goto("/workspace");
  const firstCard = page.locator('main a[href^="/workspace/"]').first();
  if (
    await firstCard
      .waitFor({ state: "visible", timeout: 8000 })
      .then(() => true)
      .catch(() => false)
  ) {
    await firstCard.click();
    await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 20_000 });
  } else {
    await createPrivatePage(page);
  }

  // Let the editor settle before interacting with the header.
  await expect(
    page.locator(".ProseMirror, .bn-editor").first(),
  ).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1000);
}

test.describe("breadcrumb workspace-home — golden paths", () => {
  test("the Home control returns to the workspace home", async ({ page }) => {
    await openAPage(page);

    // The breadcrumb Home link is an <a href="/workspace"> with an explicit
    // aria-label, living in the breadcrumb nav inside <main>. Scope to main so
    // we don't match the collapsed-sidebar brand link (same label).
    const homeLink = page
      .locator("main")
      .getByRole("link", { name: /workspace home/i });
    await expect(homeLink).toBeVisible({ timeout: 20_000 });
    await expect(homeLink).toHaveAttribute("href", "/workspace");

    await homeLink.click();

    // Clicking it lands back on the home grid — the URL is exactly /workspace
    // (no page id segment).
    await expect(page).toHaveURL(/\/workspace\/?$/, { timeout: 20_000 });

    // Sanity: the home hero renders again, confirming we're on the landing page.
    await expect(page.getByText(/all-in-one/i).first()).toBeVisible({
      timeout: 20_000,
    });
  });
});
