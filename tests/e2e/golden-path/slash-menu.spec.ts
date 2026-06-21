import { test, expect } from "@playwright/test";
import { newBlankPage, slashInsert } from "./_helpers";

// Golden path: the "/" slash menu converts the current block into the core
// block types. We assert the block STRUCTURE the editor produces (BlockNote
// renders real <h1>/<li> elements with ARIA roles) rather than typed text,
// since focus after the menu click can land in a sibling block.

test.describe("slash menu — block insertion", () => {
  test("'/' inserts a heading block", async ({ page }) => {
    await newBlankPage(page);
    const editor = page.locator("[contenteditable='true']").first();
    await expect(editor.getByRole("heading")).toHaveCount(0);

    await slashInsert(page, "heading", /Heading 1/i);

    await expect(editor.getByRole("heading").first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test("'- ' markdown shortcut creates a bulleted list item", async ({
    page,
  }) => {
    await newBlankPage(page);
    const editor = page.locator("[contenteditable='true']").first();
    await editor.click();
    // BlockNote converts a leading "- " into a bullet list block.
    await page.keyboard.type("- list item", { delay: 25 });

    await expect(
      editor
        .getByRole("listitem")
        .first()
        .or(editor.locator('[data-content-type="bulletListItem"]').first())
        .or(editor.locator("ul li").first()),
    ).toBeVisible({ timeout: 10_000 });
  });
});
