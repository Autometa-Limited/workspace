import { test, expect } from "@playwright/test";
import { createPageViaApi } from "./_helpers";

// Regression for the "Private page wrongly shows up in Strays" fix
// (src/lib/workspace/strays.ts — scan now filters created_by IS NULL).
//
// A Private page is a top-level page with no parent AND no teamspace — exactly
// the shape the orphan scan used to flag. But such a page WITH a creator is
// reachable by that creator (getWorkspacePage returns rootCreatedBy === user),
// so it is NOT broken and must not appear on the Strays surface. Only a
// creator-LESS such page is a true orphan. createPageViaApi inserts parent_id
// null + teamspace_id null + created_by = the QA Tester, i.e. a legit Private
// page, so it must NOT be listed as a stray.

test.describe("strays — Private pages are not strays", () => {
  test("a freshly created Private page does not appear on the Strays page", async ({
    page,
  }) => {
    const title = `e2e-private-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    await createPageViaApi(title);

    // The Strays page sweeps on load (listWorkspaceStrays → scanWorkspaceStrays),
    // so this exercises the live scan, not a stale snapshot.
    await page.addInitScript(() =>
      localStorage.setItem("ws-tour-v1-seen", "1"),
    );
    await page.goto("/workspace/strays", { waitUntil: "domcontentloaded" });

    // Let the sweep + render settle.
    await expect(
      page.getByRole("heading", { name: /strays/i }).first(),
    ).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500);

    // Our Private page's (unique) title must not be listed as a stray.
    await expect(page.getByText(title, { exact: false })).toHaveCount(0);
  });
});
