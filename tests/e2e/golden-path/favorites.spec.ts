import { test, expect } from "@playwright/test";
import { newBlankPage, setPageTitle } from "./_helpers";

// Golden path: star a page from its header → it surfaces on the Favorites view.

test.describe("favorites — golden path", () => {
  test("starring a page pins it under Favorites", async ({ page }) => {
    const title = `fav-${Date.now()}`;
    await newBlankPage(page);
    await setPageTitle(page, title);

    // Header star toggle: "Add to favorites" → "Remove from favorites".
    await page.getByRole("button", { name: /add to favorites/i }).click();
    await expect(
      page.getByRole("button", { name: /remove from favorites/i }),
    ).toBeVisible();

    // toggleFavoritePage is fire-and-forget; navigating immediately would abort
    // the in-flight write. Give it a beat to commit before leaving the page.
    await page.waitForTimeout(3000);

    // The Favorites route is a one-shot server fetch, so re-navigate until the
    // write is visible (belt-and-suspenders with the settle wait above).
    await expect(async () => {
      await page.goto("/workspace/favorites");
      await expect(
        page.getByRole("heading", { name: /^favorites$/i }),
      ).toBeVisible();
      await expect(page.getByText(title).first()).toBeVisible({ timeout: 4000 });
    }).toPass({ timeout: 30_000 });
  });
});
