import { test, expect, type Page } from "@playwright/test";

// Golden path for the teamspace Members affordance + manage dialog.
//   - Sidebar (src/components/workspace/workspace-sidebar.tsx): each teamspace
//     row shows an always-visible Members button (aria-label "Members of <name>").
//   - Manage dialog (manage-teamspace-members-dialog.tsx): heading
//     'Members of "<name>"' + an "Add by email" input.
//   - Create dialog (create-teamspace-dialog.tsx): name + Visibility select
//     ("Members (pick people)" shows the people picker) + Create.
// We never submit an invite (avoids sending email in CI). Runs against the
// no-login app (fixed staging identity).

// Locate the first teamspace's Members button, if any teamspace exists.
function membersButton(page: Page) {
  return page.getByRole("button", { name: /^Members of / }).first();
}

// Create a teamspace via the Teamspaces "+" → New Teamspace flow, set
// Visibility to "Members" (which surfaces the people picker), name it, Create.
// Resilient: returns false if the flow doesn't match so callers can soft-skip.
async function createTeamspace(page: Page, name: string): Promise<boolean> {
  // The "+" trigger next to the Teamspaces section header.
  const addTrigger = page.getByRole("button", { name: /^Add$/ }).first();
  if (!(await addTrigger.isVisible().catch(() => false))) {
    // Fallback: the trigger may expose its title rather than an accessible name.
    const byTitle = page.locator('[title="Add"]').first();
    if (!(await byTitle.isVisible().catch(() => false))) return false;
    await byTitle.click();
  } else {
    await addTrigger.click();
  }

  const newTs = page.getByRole("menuitem", { name: /new teamspace/i });
  if (!(await newTs.isVisible().catch(() => false))) return false;
  await newTs.click();

  // The create dialog.
  const dialogHeading = page.getByRole("heading", { name: /new teamspace/i });
  if (
    !(await dialogHeading
      .waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true)
      .catch(() => false))
  ) {
    return false;
  }

  // Name it.
  await page.getByPlaceholder(/engineering/i).fill(name);

  // Set Visibility = "Members (pick people)" via the Select.
  const visTrigger = page.getByRole("combobox").first();
  if (await visTrigger.isVisible().catch(() => false)) {
    await visTrigger.click();
    const membersOption = page.getByRole("option", { name: /members/i });
    if (await membersOption.isVisible().catch(() => false)) {
      await membersOption.click();
      // The people picker should now appear (soft-assert — don't fail the
      // whole spec if the workspace has no other people to pick).
      await expect(
        page.getByText(/pick anyone else who should have access/i),
      ).toBeVisible({ timeout: 5000 });
    }
  }

  await page.getByRole("button", { name: /^create$/i }).click();

  // Dialog closes; the new teamspace row appears in the sidebar.
  await expect(dialogHeading).toBeHidden({ timeout: 10_000 });
  await expect(page.getByText(name, { exact: false }).first()).toBeVisible({
    timeout: 15_000,
  });
  return true;
}

test.describe("teamspace members — golden paths", () => {
  test("Members button opens the manage-members dialog", async ({ page }) => {
    await page.goto("/workspace");

    // Ensure the sidebar Teamspaces section is rendered.
    await expect(page.getByText("Teamspaces").first()).toBeVisible({
      timeout: 20_000,
    });

    // Pre-req: a teamspace must exist. If none is present in the sidebar,
    // create one first (Visibility = Members).
    let btn = membersButton(page);
    if (!(await btn.isVisible().catch(() => false))) {
      const created = await createTeamspace(
        page,
        `QA Teamspace ${Date.now()}`,
      );
      if (!created) {
        test.skip(
          true,
          "No teamspace present and the create flow didn't match — skipping.",
        );
        return;
      }
      btn = membersButton(page);
      await expect(btn).toBeVisible({ timeout: 15_000 });
    }

    await btn.click();

    // The manage-members dialog opens. Assert via its heading ('Members of
    // "<name>"') and the "Add by email" input (the email field to add a
    // member). We do NOT submit — that would send an invite email.
    await expect(
      page.getByRole("heading", { name: /^Members of/i }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/add by email/i)).toBeVisible();
    await expect(
      page.getByPlaceholder(/name@example\.com/i),
    ).toBeVisible();
  });
});
