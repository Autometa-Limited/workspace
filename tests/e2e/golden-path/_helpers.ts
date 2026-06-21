import { type Page, expect } from "@playwright/test";

// Shared golden-path helpers. The standalone workspace runs in no-login mode
// (fixed staging identity = "QA Tester"), so every flow works without auth.

// The no-login staging identity (src/lib/actions/user.ts → getTestStagingUser).
const TEST_PERSON_ID = "0a60e74f-5663-4203-b182-d5ed510606c0";

// Talk to PostgREST directly with fetch (the supabase-js client pulls in a
// realtime WebSocket that Node 20 lacks). Service-role key bypasses RLS.
function restHeaders() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !key) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY required for e2e page setup",
    );
  }
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
}

const restBase = () => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`;

async function qaOrgId(headers: Record<string, string>): Promise<string> {
  const res = await fetch(
    `${restBase()}/people?id=eq.${TEST_PERSON_ID}&select=org_id`,
    { headers },
  );
  const people = (await res.json()) as Array<{ org_id: string }>;
  if (!people?.[0]?.org_id) throw new Error("QA Tester person/org not found");
  return people[0].org_id;
}

// Insert a workspace_pages row (page or database) directly. Mirrors the
// createPage server action's insert; returns the new page id.
async function insertPage(
  title: string,
  pageType: "page" | "database",
): Promise<string> {
  const headers = restHeaders();
  const orgId = await qaOrgId(headers);
  const res = await fetch(`${restBase()}/workspace_pages`, {
    method: "POST",
    headers: { ...headers, Prefer: "return=representation" },
    body: JSON.stringify({
      org_id: orgId,
      title,
      parent_id: null,
      page_type: pageType,
      position: 0,
      created_by: TEST_PERSON_ID,
      content: [],
    }),
  });
  if (!res.ok) {
    throw new Error(`insertPage failed (${res.status}): ${await res.text()}`);
  }
  const rows = (await res.json()) as Array<{ id: string }>;
  if (!rows?.[0]?.id) throw new Error("insertPage: no id returned");
  return rows[0].id;
}

// Create a workspace page directly via PostgREST — skips the flaky UI "New page"
// click (which intermittently fails to navigate under load, the single biggest
// source of e2e flake). Pass a unique title so the page is findable later.
export async function createPageViaApi(
  title = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
): Promise<{ id: string; title: string }> {
  const id = await insertPage(title, "page");
  return { id, title };
}

// Create a fully-functional database (page + auto-mirrored workspace_databases
// row + a Title property + a default Table view) so the table actually renders.
// Mirrors the createDatabase server action.
export async function createDatabaseViaApi(
  title = `e2e-db-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
): Promise<{ id: string; title: string }> {
  const headers = restHeaders();
  const id = await insertPage(title, "database");

  // The insert trigger auto-creates the workspace_databases mirror — poll for it.
  let wdbId: string | undefined;
  for (let i = 0; i < 12; i++) {
    const r = await fetch(
      `${restBase()}/workspace_databases?page_id=eq.${id}&select=id`,
      { headers },
    );
    const rows = (await r.json()) as Array<{ id: string }>;
    if (rows?.[0]?.id) {
      wdbId = rows[0].id;
      break;
    }
    await new Promise((res) => setTimeout(res, 300));
  }
  if (!wdbId) throw new Error("createDatabaseViaApi: mirror row not found");

  const propRes = await fetch(`${restBase()}/database_properties`, {
    method: "POST",
    headers,
    body: JSON.stringify([
      {
        database_id: id,
        workspace_database_id: wdbId,
        name: "Title",
        type: "title",
        options: {},
        position: 0,
      },
    ]),
  });
  if (!propRes.ok) {
    throw new Error(`createDatabaseViaApi prop insert: ${await propRes.text()}`);
  }
  const viewRes = await fetch(`${restBase()}/database_views`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      database_id: id,
      workspace_database_id: wdbId,
      name: "Table",
      type: "table",
      config: {},
      position: 0,
    }),
  });
  if (!viewRes.ok) {
    throw new Error(`createDatabaseViaApi view insert: ${await viewRes.text()}`);
  }
  return { id, title };
}

// Create a fresh page (via the API, not the UI) and open its editor, returning
// the page id. The bare-id URL canonical-redirects to the title slug.
export async function newBlankPage(page: Page, title?: string): Promise<string> {
  const { id } = await createPageViaApi(title);
  await page.addInitScript(() =>
    localStorage.setItem("ws-tour-v1-seen", "1"),
  );
  await page.goto(`/workspace/${id}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("[contenteditable='true']").first()).toBeVisible({
    timeout: 30_000,
  });
  // The bare-id URL canonical-redirects to the title slug (client-side). Wait
  // for it so callers that read page.url() get the slug, matching sidebar/Home
  // links (which use the slug, not the raw id).
  await page
    .waitForURL(/-[0-9a-f]{32}(?:[/?#]|$)/i, { timeout: 15_000 })
    .catch(() => {});
  await page.waitForTimeout(1000); // let the editor settle/mount
  return id;
}

// Insert a block via the "/" slash menu. The menu is occasionally slow to open,
// so retry a few times (mirrors inline-database.spec.ts).
export async function slashInsert(
  page: Page,
  query: string,
  optionText: RegExp,
): Promise<void> {
  const editor = page.locator("[contenteditable='true']").first();
  for (let attempt = 0; attempt < 6; attempt++) {
    await editor.click();
    await page.waitForTimeout(250);
    await page.keyboard.type("/", { delay: 25 });
    const menu = page
      .locator(".bn-suggestion-menu, [class*='suggestion']")
      .first();
    const opened = await menu
      .waitFor({ timeout: 2500 })
      .then(() => true)
      .catch(() => false);
    if (!opened) {
      await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(250);
      continue;
    }
    await page.keyboard.type(query, { delay: 25 });
    await page.waitForTimeout(700);
    const item = page.getByText(optionText).first();
    if (await item.count()) {
      await item.click();
      return;
    }
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(250);
  }
  throw new Error(`slash insert failed for "${query}"`);
}

// Insert an inline database embed and wait for its table to render.
export async function insertInlineDatabase(page: Page): Promise<void> {
  await slashInsert(page, "database", /Database — Inline/i);
  await expect(page.locator("table thead th").first()).toBeVisible({
    timeout: 25_000,
  });
}
