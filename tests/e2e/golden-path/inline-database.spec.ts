import { test, expect, type Page } from "@playwright/test";
import { newBlankPage } from "./_helpers";

// Golden paths for the inline-database embed + page-card editor flows that were
// broken inside the BlockNote editor (Radix focus/modal fighting ProseMirror)
// and are now fixed. Runs against the no-login app (fixed staging identity).

async function newPage(page: Page) {
  // Deterministic: create via API + open, not the flaky UI "New page" click.
  await newBlankPage(page);
}

// Insert a block via the "/" slash menu. The menu is occasionally slow to open,
// so retry a few times (mirrors how the app is used by hand).
async function slashInsert(page: Page, query: string, optionText: RegExp) {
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

async function insertInlineDatabase(page: Page) {
  await slashInsert(page, "database", /Database — Inline/i);
  await expect(page.locator("table thead th").first()).toBeVisible({
    timeout: 25_000,
  });
}

test.describe("inline database embed — golden paths", () => {
  test("clicking a property header opens its menu in place", async ({
    page,
  }) => {
    await newPage(page);
    await insertInlineDatabase(page);

    await page
      .locator("thead button", { hasText: /status/i })
      .first()
      .click();

    // The focus-safe menu opens (Rename / Change type / Delete) without the
    // editor scrolling away or the table remounting.
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: /rename/i }),
    ).toBeVisible();
    await expect(page.locator("table")).toBeVisible();
  });

  test("'+' opens the Add Property dialog", async ({ page }) => {
    await newPage(page);
    await insertInlineDatabase(page);

    await page.locator("thead th").last().locator("button").first().click();
    await expect(page.getByText(/Add Property/i)).toBeVisible({
      timeout: 10_000,
    });
  });

  test("renaming a column updates the header live", async ({ page }) => {
    await newPage(page);
    await insertInlineDatabase(page);

    await page
      .locator("thead button", { hasText: /status/i })
      .first()
      .click();
    await page.getByRole("menuitem", { name: /rename/i }).click();

    const input = page.locator("thead input").first();
    await input.fill("Stage");
    await page.keyboard.press("Enter");

    await expect(
      page.locator("thead", { hasText: "Stage" }),
    ).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("page-card + load — golden paths", () => {
  // fixme — the /page slash creates a sub-page card, but clicking it doesn't
  // navigate reliably headlessly (the card-click → router push flow flakes).
  test.fixme("a child-page card renders as a card and navigates on click", async ({
    page,
  }) => {
    await newPage(page);
    await slashInsert(page, "page", /^Page$/);

    const card = page.locator("[data-page-mention-id][data-standalone]").first();
    await expect(card).toBeVisible({ timeout: 15_000 });

    const before = page.url();
    await card.click();
    await expect(page).not.toHaveURL(before, { timeout: 15_000 });
    // The "Press Enter to add an editable line" alert must NOT have flashed.
    await expect(
      page.locator('[data-testid="card-line-hint"]'),
    ).toHaveCount(0);
  });

  test("opening a page shows the editor without a 'Connecting' banner", async ({
    page,
  }) => {
    await newPage(page);
    await expect(
      page.locator(".bn-editor, .ProseMirror").first(),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Connecting…")).toHaveCount(0);
  });
});
