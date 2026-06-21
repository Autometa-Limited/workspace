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

    // The Favorites route is a one-shot server fetch, so re-navigate until the
    // toggleFavoritePage write has committed (the optimistic header flip above
    // can land before the server round-trip finishes).
    await expect(async () => {
      await page.goto("/workspace/favorites");
      await expect(
        page.getByRole("heading", { name: /^favorites$/i }),
      ).toBeVisible();
      await expect(page.getByText(title).first()).toBeVisible({ timeout: 4000 });
    }).toPass({ timeout: 30_000 });
  });
});
