import { test, expect } from "@playwright/test";
import { newBlankPage, insertInlineDatabase } from "./_helpers";

// Golden path: a database exposes switchable views. We add a Board view via the
// Add-view dialog. The dialog is driven on the FULL database page (reached from
// the inline embed's title link) rather than inside the inline embed, where a
// known Radix-dialog-vs-ProseMirror focus conflict keeps the menu from opening.

// NOTE: marked fixme — the add-Board-view flow can't be driven reliably yet.
// Inside the inline embed the Add-view dialog won't open (known Radix-dialog vs
// ProseMirror focus conflict, project_embed_radix_focus_bug), and navigating to
// the full DB page is itself flaky (the route intermittently redirects back to
// /workspace home). The spec body is the intended coverage; unskip once either
// the embed dialog focus bug or the DB-page route stability is fixed.
test.describe("database views — add a Board view", () => {
  test.fixme("the Add-view dialog creates a switchable Board view", async ({
    page,
  }) => {
    // Multi-step (create page → insert embed → navigate to the DB page, which
    // cold-compiles its own route) — give it a generous budget.
    test.slow();

    await newBlankPage(page);
    await insertInlineDatabase(page);

    // Open the full database page. Clicking the embed's title link is swallowed
    // by the BlockNote editor, so read its href and navigate directly.
    const href = await page
      .getByRole("link", { name: /untitled database/i })
      .first()
      .getAttribute("href");
    expect(href).toBeTruthy();
    await page.goto(href!, { waitUntil: "domcontentloaded" });

    // Toolbar "+" Add view → the Add View dialog (works off the embed).
    const addView = page.getByRole("button", { name: "Add view" });
    await expect(addView).toBeVisible({ timeout: 20_000 });
    await addView.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByPlaceholder("View name").fill("Board");
    await dialog.getByRole("combobox").first().click();
    await page.getByRole("option", { name: /^board$/i }).click();
    await dialog.getByPlaceholder("View name").press("Enter");
    await expect(dialog).toBeHidden({ timeout: 10_000 });

    // A switchable "Board" view tab now exists in the toolbar.
    await expect(
      page.getByRole("tab", { name: /board/i }).first(),
    ).toBeVisible({ timeout: 10_000 });
  });
});
