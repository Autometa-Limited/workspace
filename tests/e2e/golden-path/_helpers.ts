import { type Page, expect } from "@playwright/test";

// Shared golden-path helpers. The standalone workspace runs in no-login mode
// (fixed staging identity), so every flow starts from /workspace with no auth.

// Create a fresh blank page and land on its editor, returning the URL slug.
// "New page" either creates directly or — when teamspaces exist — opens a menu
// offering "Private"; handle both (mirrors empty-page-actions.spec.ts, which
// is the create flow that actually passes against the seeded staging DB).
export async function newBlankPage(page: Page): Promise<string> {
  await page.addInitScript(() =>
    localStorage.setItem("ws-tour-v1-seen", "1"),
  );
  await page.goto("/workspace");
  await page
    .getByRole("button", { name: /^new page$/i })
    .first()
    .click();

  const privateItem = page.getByRole("menuitem", { name: /^private$/i });
  if (
    await privateItem
      .first()
      .waitFor({ state: "visible", timeout: 1500 })
      .then(() => true)
      .catch(() => false)
  ) {
    await privateItem.first().click();
  }

  await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 20_000 });
  await page.waitForTimeout(1500); // let the row commit + editor mount
  return new URL(page.url()).pathname.split("/").pop()!;
}

// Give the current page a title via the page-title input ("New page" placeholder).
// handleTitleBlur saves in a transition then router.replace()s to the slugified
// URL — so waiting for the slug to contain the title guarantees the title
// actually persisted before the caller navigates away (otherwise the in-flight
// save is aborted by the navigation and the page stays "Untitled").
export async function setPageTitle(page: Page, title: string): Promise<void> {
  const input = page.getByPlaceholder("New page");
  await input.click();
  await input.fill(title);
  await input.press("Enter");
  await expect(page).toHaveURL(new RegExp(title, "i"), { timeout: 15_000 });
}

// Insert a block via the "/" slash menu. The menu is occasionally slow to open,
// so retry a few times (mirrors inline-database.spec.ts).
export async function slashInsert(
  page: Page,
  query: string,
  optionText: RegExp,
): Promise<void> {
  const editor = page.locator("[contenteditable='true']").first();
  for (let attempt = 0; attempt < 6; attempt++) {
    await editor.click();
    await page.waitForTimeout(250);
    await page.keyboard.type("/", { delay: 25 });
    const menu = page
      .locator(".bn-suggestion-menu, [class*='suggestion']")
      .first();
    const opened = await menu
      .waitFor({ timeout: 2500 })
      .then(() => true)
      .catch(() => false);
    if (!opened) {
      await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(250);
      continue;
    }
    await page.keyboard.type(query, { delay: 25 });
    await page.waitForTimeout(700);
    const item = page.getByText(optionText).first();
    if (await item.count()) {
      await item.click();
      return;
    }
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(250);
  }
  throw new Error(`slash insert failed for "${query}"`);
}

// Insert an inline database embed and wait for its table to render.
export async function insertInlineDatabase(page: Page): Promise<void> {
  await slashInsert(page, "database", /Database — Inline/i);
  await expect(page.locator("table thead th").first()).toBeVisible({
    timeout: 25_000,
  });
}
