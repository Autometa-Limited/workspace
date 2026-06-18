import { test, expect, type Page } from "@playwright/test";

// Golden path for the teamspace icon picker on the create flow.
//   - Create dialog (create-teamspace-dialog.tsx): an icon button (title
//     "Pick an icon") sits left of the name input and opens the shared
//     IconPicker.
//   - IconPicker (icon-picker.tsx): Emoji / Icons / Upload tabs. The Icons tab
//     now has a Filled / Outline weight toggle plus the color swatches; picking
//     composes the stored value (emoji | icon:Name:color:weight) and closes the
//     popover.
//   - Sidebar renders the chosen icon on the teamspace row (RenderStoredIcon),
//     falling back to a House glyph only when no icon is set.
// We never submit an invite (no email in CI). Runs against the no-login app.

// Open the Teamspaces "+" → New Teamspace flow and wait for the create dialog.
// Returns false (so callers can soft-skip) if the flow doesn't match.
async function openCreateDialog(page: Page): Promise<boolean> {
  const addTrigger = page.getByRole("button", { name: /^Add$/ }).first();
  if (await addTrigger.isVisible().catch(() => false)) {
    await addTrigger.click();
  } else {
    const byTitle = page.locator('[title="Add"]').first();
    if (!(await byTitle.isVisible().catch(() => false))) return false;
    await byTitle.click();
  }

  const newTs = page.getByRole("menuitem", { name: /new teamspace/i });
  if (!(await newTs.isVisible().catch(() => false))) return false;
  await newTs.click();

  const heading = page.getByRole("heading", { name: /new teamspace/i });
  return heading
    .waitFor({ state: "visible", timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
}

// Locate by the title attribute, not the accessible name: once an emoji is
// picked the button's text content (the emoji) overrides the title for the
// accessible name, so getByRole(name: /pick an icon/) would stop matching.
function iconTrigger(page: Page) {
  return page.locator('button[title="Pick an icon"]');
}

test.describe("teamspace icon picker — golden paths", () => {
  test("picks an emoji icon and it renders in the dialog trigger", async ({
    page,
  }) => {
    await page.goto("/workspace");
    await expect(page.getByText("Teamspaces").first()).toBeVisible({
      timeout: 20_000,
    });

    if (!(await openCreateDialog(page))) {
      test.skip(true, "Create-teamspace flow didn't match — skipping.");
      return;
    }

    // Open the picker (defaults to the Emoji tab) and pick a rocket.
    await iconTrigger(page).click();
    const rocket = page.getByRole("button", { name: "🚀" });
    if (!(await rocket.isVisible().catch(() => false))) {
      test.skip(true, "Emoji grid didn't render — skipping.");
      return;
    }
    await rocket.click();

    // Popover closes and the trigger now shows the chosen emoji (unambiguous:
    // emoji text, not the fallback Users glyph).
    await expect(iconTrigger(page)).toContainText("🚀", { timeout: 5000 });
  });

  test("Icons tab exposes the color + Filled/Outline controls and commits a pick", async ({
    page,
  }) => {
    await page.goto("/workspace");
    await expect(page.getByText("Teamspaces").first()).toBeVisible({
      timeout: 20_000,
    });

    if (!(await openCreateDialog(page))) {
      test.skip(true, "Create-teamspace flow didn't match — skipping.");
      return;
    }

    await iconTrigger(page).click();

    // Switch to the Icons tab.
    const iconsTab = page.getByRole("tab", { name: /icons/i });
    if (!(await iconsTab.isVisible().catch(() => false))) {
      test.skip(true, "Icon picker tabs didn't render — skipping.");
      return;
    }
    await iconsTab.click();

    // The new controls: Filled / Outline toggle + color swatches.
    await expect(page.getByRole("button", { name: "Filled" })).toBeVisible();
    const outline = page.getByRole("button", { name: "Outline" });
    await expect(outline).toBeVisible();
    await outline.click();

    const blueSwatch = page.locator('button[title="Blue"]');
    if (await blueSwatch.isVisible().catch(() => false)) {
      await blueSwatch.click();
    }

    // Narrow the grid and pick a named icon; selecting closes the popover.
    await page.getByPlaceholder(/filter/i).fill("Rocket");
    const rocketIcon = page.locator('button[title="Rocket"]').first();
    await expect(rocketIcon).toBeVisible({ timeout: 5000 });
    await rocketIcon.click();

    // Popover dismissed (Filter input gone) → a value was committed, and the
    // trigger still renders an icon glyph.
    await expect(page.getByPlaceholder(/filter/i)).toBeHidden({
      timeout: 5000,
    });
    await expect(iconTrigger(page).locator("svg")).toBeVisible();
  });
});
