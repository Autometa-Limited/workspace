import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  recordStray,
  scanWorkspaceStrays,
  getUnresolvedStrayCount,
} from "../strays";

// Minimal fake Supabase. Every chain method returns the builder; awaiting the
// builder resolves the next queued response for that table. upsert/update calls
// are recorded so we can assert payloads.
type Resp = { data?: unknown; error?: unknown; count?: number };
type Call = { table: string; op: string; values?: unknown; options?: unknown };

function makeSupabase(byTable: Record<string, Resp[]>, calls: Call[]) {
  const queues: Record<string, Resp[]> = {};
  for (const [t, rs] of Object.entries(byTable)) queues[t] = [...rs];
  const nextResp = (table: string): Resp =>
    queues[table]?.shift() ?? { data: null };

  function builder(table: string) {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "order", "limit"]) {
      chain[m] = () => chain;
    }
    // Record `.is(column, value)` filters so tests can assert the query shape
    // (e.g. the orphan scan must filter created_by IS NULL).
    chain.is = (column: unknown, value: unknown) => {
      calls.push({ table, op: "is", values: { column, value } });
      return chain;
    };
    chain.upsert = (values: unknown, options: unknown) => {
      calls.push({ table, op: "upsert", values, options });
      return chain;
    };
    chain.update = (values: unknown) => {
      calls.push({ table, op: "update", values });
      return chain;
    };
    chain.then = (resolve: (v: Resp) => unknown) => resolve(nextResp(table));
    return chain;
  }
  return { from: (t: string) => builder(t) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("recordStray", () => {
  it("upserts a stray with dedup on (org_id, page_id, reason)", async () => {
    const calls: Call[] = [];
    const supabase = makeSupabase({ workspace_strays: [{ error: null }] }, calls);

    await recordStray(supabase as never, {
      orgId: "org-1",
      pageId: "page-9",
      reason: "orphan_no_parent",
      detail: { title: "Lost Page" },
      source: "mcp",
    });

    const upsert = calls.find((c) => c.op === "upsert");
    expect(upsert?.table).toBe("workspace_strays");
    expect(upsert?.values).toMatchObject({
      org_id: "org-1",
      page_id: "page-9",
      entity_type: "page",
      reason: "orphan_no_parent",
      detail: { title: "Lost Page" },
      source: "mcp",
    });
    expect(upsert?.options).toMatchObject({
      onConflict: "org_id,page_id,reason",
      ignoreDuplicates: true,
    });
  });

  it("never throws when the upsert errors (e.g. table missing pre-migration)", async () => {
    const calls: Call[] = [];
    const supabase = makeSupabase(
      { workspace_strays: [{ error: { message: "relation does not exist" } }] },
      calls,
    );
    await expect(
      recordStray(supabase as never, {
        orgId: "org-1",
        reason: "orphan_no_parent",
        source: "ui",
      }),
    ).resolves.toBeUndefined();
  });
});

describe("scanWorkspaceStrays", () => {
  it("records each orphan and returns the orphan count", async () => {
    const calls: Call[] = [];
    const supabase = makeSupabase(
      {
        workspace_pages: [
          {
            data: [
              { id: "o1", title: "Orphan One", page_type: "page" },
              { id: "o2", title: "Orphan DB", page_type: "database" },
            ],
          },
        ],
        // two recordStray upserts, then auto-resolve select (no open strays)
        workspace_strays: [{ error: null }, { error: null }, { data: [] }],
      },
      calls,
    );

    const count = await scanWorkspaceStrays(supabase as never, "org-1");
    expect(count).toBe(2);

    const upserts = calls.filter((c) => c.op === "upsert");
    expect(upserts).toHaveLength(2);
    expect(upserts[1].values).toMatchObject({
      page_id: "o2",
      entity_type: "database",
      reason: "orphan_no_parent",
      source: "scan",
    });
  });

  it("only scans creator-LESS top-level teamspace-less pages (Private pages, which have a creator, are not strays)", async () => {
    const calls: Call[] = [];
    const supabase = makeSupabase(
      {
        workspace_pages: [{ data: [] }],
        workspace_strays: [{ data: [] }], // auto-resolve select
      },
      calls,
    );

    await scanWorkspaceStrays(supabase as never, "org-1");

    // The orphan query must filter parent_id, teamspace_id, AND created_by all
    // NULL — the created_by guard is what keeps legitimate Private pages
    // (created_by set, reachable by their creator) out of the stray surface.
    const isFilters = calls
      .filter((c) => c.table === "workspace_pages" && c.op === "is")
      .map((c) => (c.values as { column: string }).column);
    expect(isFilters).toContain("parent_id");
    expect(isFilters).toContain("teamspace_id");
    expect(isFilters).toContain("created_by");
  });

  it("auto-resolves open strays whose page is no longer an orphan", async () => {
    const calls: Call[] = [];
    const supabase = makeSupabase(
      {
        // current orphans: only o1 (o2 was fixed)
        workspace_pages: [{ data: [{ id: "o1", title: "Still Lost", page_type: "page" }] }],
        workspace_strays: [
          { error: null }, // recordStray(o1)
          { data: [
            { id: "stray-o1", page_id: "o1" },
            { id: "stray-o2", page_id: "o2" }, // o2 fixed → should resolve
          ] }, // auto-resolve select
          { error: null }, // auto-resolve update
        ],
      },
      calls,
    );

    await scanWorkspaceStrays(supabase as never, "org-1");

    const update = calls.find((c) => c.op === "update");
    expect(update?.table).toBe("workspace_strays");
    expect(update?.values).toMatchObject({ resolved: true });
  });

  it("returns 0 when the orphan query errors", async () => {
    const calls: Call[] = [];
    const supabase = makeSupabase(
      { workspace_pages: [{ error: { message: "boom" } }] },
      calls,
    );
    expect(await scanWorkspaceStrays(supabase as never, "org-1")).toBe(0);
  });
});

describe("getUnresolvedStrayCount", () => {
  it("returns the exact unresolved count", async () => {
    const calls: Call[] = [];
    const supabase = makeSupabase(
      { workspace_strays: [{ count: 3, data: null }] },
      calls,
    );
    expect(await getUnresolvedStrayCount(supabase as never, "org-1")).toBe(3);
  });

  it("returns 0 on error", async () => {
    const calls: Call[] = [];
    const supabase = makeSupabase(
      { workspace_strays: [{ error: { message: "no table" } }] },
      calls,
    );
    expect(await getUnresolvedStrayCount(supabase as never, "org-1")).toBe(0);
  });
});
