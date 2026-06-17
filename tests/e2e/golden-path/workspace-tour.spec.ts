import { test, expect, type Page } from "@playwright/test";

// Golden path for the first-run guided tour (src/components/workspace/workspace-tour.tsx).
// The tour shows a welcome card on first visit, then a 4-step spotlight walkthrough.
// "Seen" state lives in localStorage under "ws-tour-v1-seen"; clearing it (or using the
// sidebar Settings → "Take a tour") re-triggers the welcome. Runs against the no-login app.

const WELCOME_TEXT = /Welcome to your workspace/i;

// Advance the running tour by clicking the Next/Done button until it disappears.
async function clickThroughSteps(page: Page) {
  for (let i = 0; i < 8; i++) {
    const btn = page.getByRole("button", { name: /^(Next|Done)$/ });
    if ((await btn.count()) === 0 || !(await btn.first().isVisible())) break;
    await btn.first().click();
    await page.waitForTimeout(400);
  }
}

test.describe("workspace guided tour — golden paths", () => {
  test("first-run welcome runs through all steps and closes", async ({
    page,
  }) => {
    // Make sure the tour thinks it's never been seen so the welcome auto-shows.
    await page.addInitScript(() =>
      localStorage.removeItem("ws-tour-v1-seen"),
    );
    await page.goto("/workspace");

    // Welcome card.
    await expect(page.getByText(WELCOME_TEXT)).toBeVisible({
      timeout: 15_000,
    });
    const showMe = page.getByRole("button", { name: /show me/i });
    await expect(showMe).toBeVisible();
    await showMe.click();

    // First step card.
    await expect(page.getByText(/Step 1 of/i)).toBeVisible({
      timeout: 10_000,
    });

    // Walk through every step until the tour closes (last button is "Done").
    await clickThroughSteps(page);

    // The step card is gone — no "Step X of Y" indicator remains.
    await expect(page.getByText(/Step \d+ of/i)).toHaveCount(0);
    await expect(page.getByText(WELCOME_TEXT)).toHaveCount(0);
  });

  test("replay from Settings → Take a tour re-opens the welcome", async ({
    page,
  }) => {
    // Mark the tour as already seen so it does NOT auto-show on load.
    await page.addInitScript(() =>
      localStorage.setItem("ws-tour-v1-seen", "1"),
    );
    await page.goto("/workspace");

    // No welcome on load.
    await page.waitForTimeout(1500);
    await expect(page.getByText(WELCOME_TEXT)).toHaveCount(0);

    // Open the sidebar Settings menu (desktop sidebar; default viewport is desktop).
    await page
      .getByRole("button", { name: /^settings$/i })
      .first()
      .click();

    // Click "Take a tour" → welcome card returns.
    await page.getByRole("menuitem", { name: /take a tour/i }).click();
    await expect(page.getByText(WELCOME_TEXT)).toBeVisible({
      timeout: 10_000,
    });
  });
});
