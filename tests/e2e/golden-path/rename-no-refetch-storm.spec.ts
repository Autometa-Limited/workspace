import { test, expect } from "@playwright/test";
import { newBlankPage } from "./_helpers";

// Regression for the rename path (workspace-page-client title save +
// updatePageTitle). The fix dropped router.refresh() / revalidatePath(layout)
// — which used to refetch the whole layout RSC tree on every rename — in favour
// of router.replace (this page segment) + a tree-changed broadcast + targeted
// tag busts. This spec guards that the leaner path STILL persists the rename
// (primary, reliable), and softly flags an egregious `?_rsc=` refetch storm
// (secondary — kept soft because dev-mode HMR/RSC chatter inflates the count;
// the precise storm is verified in the Network tab).
const RSC_SOFT_CEILING = 20;

test.describe("rename — persists without a refetch storm", () => {
  test("renaming a page saves the new title and doesn't storm _rsc refetches", async ({
    page,
  }) => {
    const id = await newBlankPage(page, `e2e-rename-${Date.now()}`);

    const titleInput = page.getByPlaceholder("New page");
    await expect(titleInput).toBeVisible({ timeout: 20_000 });

    let rscCount = 0;
    const onReq = (req: { url(): string }) => {
      if (req.url().includes("_rsc")) rscCount++;
    };

    const newTitle = `e2e-renamed-${Date.now()}`;
    await titleInput.click();
    await titleInput.fill(newTitle);
    page.on("request", onReq);
    await titleInput.press("Enter"); // blur → handleTitleBlur → updatePageTitle
    await page.waitForTimeout(2500); // let the save + any refetches settle
    page.off("request", onReq);

    // Secondary (soft): no whole-layout refetch storm.
    expect
      .soft(
        rscCount,
        `expected a small number of _rsc refetches on rename, saw ${rscCount}`,
      )
      .toBeLessThanOrEqual(RSC_SOFT_CEILING);

    // Primary (reliable): the rename was persisted — reload from the id and the
    // title input shows the new value.
    await page.goto(`/workspace/${id}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByPlaceholder("New page")).toHaveValue(newTitle, {
      timeout: 20_000,
    });
  });
});
