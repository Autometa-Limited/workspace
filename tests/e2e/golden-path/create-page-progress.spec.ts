import { test, expect, type Page } from "@playwright/test";

// Golden path for the Home "New page" button (src/components/workspace/
// workspace-home.tsx → newPage). Two guarantees that regressed in turn:
//   1. the button shows a "Creating…" progress counter (BusyInline) while the
//      row is being created, and
//   2. the page actually OPENS afterwards (newPage awaits the create, then
//      navigates to the page that now exists — no optimistic-nav retry race).

// Click "New page", picking "Private" if the destination menu appears (the
// button creates directly when there are no teamspaces, else opens a menu).
async function clickNewPage(page: Page) {
  await page.goto("/workspace");
  await page
    .getByRole("button", { name: /^new page$/i })
    .first()
    .click();
  const privateItem = page.getByRole("menuitem", { name: /^private$/i });
  if (
    await privateItem
      .first()
      .waitFor({ state: "visible", timeout: 4000 })
      .then(() => true)
      .catch(() => false)
  ) {
    await privateItem.first().click();
  }
}

test.describe("home — New page progress + open", () => {
  test("shows the Creating… counter, then opens the new page", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem("ws-tour-v1-seen", "1"),
    );
    await clickNewPage(page);

    // Best-effort: the BusyInline counter ("Creating… NN%") shows on the button
    // during the create await. It can be brief, so don't fail the whole flow if
    // we miss it — the open assertion below is the hard guarantee.
    const sawCounter = await page
      .getByText(/creating/i)
      .first()
      .waitFor({ state: "visible", timeout: 4000 })
      .then(() => true)
      .catch(() => false);
    expect.soft(sawCounter, "New page button should show a Creating… counter").toBe(
      true,
    );

    // Hard guarantee: the page opens (URL navigates to a workspace page).
    await expect(page).toHaveURL(/\/workspace\/.+/, { timeout: 25_000 });
    await expect(
      page.locator("[contenteditable='true']").first(),
    ).toBeVisible({ timeout: 25_000 });
  });
});
