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

  test("'/' inserts a bulleted list item", async ({ page }) => {
    await newBlankPage(page);
    const editor = page.locator("[contenteditable='true']").first();

    await slashInsert(page, "bullet", /Bullet(ed)? List/i);

    await expect(editor.getByRole("listitem").first()).toBeVisible({
      timeout: 10_000,
    });
  });
});
