import { describe, it, expect, vi, beforeEach } from "vitest";

// getDatabaseRowsPage is the bounded chunk loader that backs the workspace
// page's progressive row fetch (replaces one unbounded select-all). These tests
// pin its contract: it asks the DB for limit+1 rows via .range(offset, …),
// reports hasMore when the extra row comes back, and trims the result to limit.
// We exercise the legacy read path (WORKSPACE_READ_DATABASE_ROWS off) since it's
// the simplest to mock; the mirror path shares the same limit/offset logic.

vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));
vi.mock("@/lib/migration-flags", () => ({
  isFlagEnabled: vi.fn().mockResolvedValue(false), // legacy read path
  trackMigrationCall: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(),
  createClient: vi.fn(),
}));
vi.mock("@/lib/data/common", () => ({
  getCurrentUser: vi.fn(),
  getCurrentUserForOrg: vi.fn(),
}));
vi.mock("@/lib/workspace/notify", () => ({
  createNotification: vi.fn(),
  sendWorkspaceAlert: vi.fn(),
}));

import { createAdminClient } from "@/lib/supabase/server";
import { getDatabaseRowsPage } from "@/lib/actions/workspace";

// A fake admin client whose workspace_pages query honours .range() against a
// fixed row set; row_values / properties come back empty (no rollups to run).
function fakeClient(allRows: { id: string }[]) {
  const rangeCalls: Array<[number, number]> = [];
  const client = {
    from: (table: string) => {
      if (table === "workspace_pages") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          range: vi.fn((from: number, to: number) => {
            rangeCalls.push([from, to]);
            return Promise.resolve({
              data: allRows.slice(from, to + 1),
              error: null,
            });
          }),
        };
      }
      if (table === "database_row_values") {
        return {
          select: vi.fn().mockReturnThis(),
          in: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      }
      // database_properties
      return {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
    },
    rangeCalls,
  };
  return client;
}

describe("getDatabaseRowsPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("fetches limit+1 via .range(offset, …) and reports hasMore + trims to limit", async () => {
    const rows = Array.from({ length: 5 }, (_, i) => ({ id: `r${i}` }));
    const client = fakeClient(rows);
    vi.mocked(createAdminClient).mockResolvedValue(client as never);

    const res = await getDatabaseRowsPage("db-1", 0, 2);

    // limit+1 = 3 rows requested as range(0, 2)
    expect(client.rangeCalls[0]).toEqual([0, 2]);
    // got 3 (> limit) → more remain, trimmed back to 2
    expect(res.hasMore).toBe(true);
    expect(res.rows.map((r) => r.id)).toEqual(["r0", "r1"]);
  });

  it("reports hasMore=false on the final partial chunk", async () => {
    const rows = Array.from({ length: 5 }, (_, i) => ({ id: `r${i}` }));
    const client = fakeClient(rows);
    vi.mocked(createAdminClient).mockResolvedValue(client as never);

    const res = await getDatabaseRowsPage("db-1", 4, 2);

    // range(4, 6) over a 5-row set → only r4 comes back (1 ≤ limit) → done
    expect(client.rangeCalls[0]).toEqual([4, 6]);
    expect(res.hasMore).toBe(false);
    expect(res.rows.map((r) => r.id)).toEqual(["r4"]);
  });
});
