import { describe, it, expect, vi, beforeEach } from "vitest";

// scanWorkspaceStrays / counts are exercised in workspace/__tests__/strays.test.ts.
// Here we mock them so we can test the data-layer assembly in isolation.
vi.mock("@/lib/workspace/strays", () => ({
  scanWorkspaceStrays: vi.fn().mockResolvedValue(0),
  getUnresolvedStrayCount: vi.fn().mockResolvedValue(0),
}));

const createAdminClient = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => createAdminClient(),
}));

import { listWorkspaceStrays, scanAndCountStrays } from "../strays";
import { getUnresolvedStrayCount } from "@/lib/workspace/strays";

type Resp = { data?: unknown; error?: unknown };

// Fake client: each table has a queue of responses; chain methods return the
// builder, awaiting resolves the next queued response for that table.
function makeSupabase(byTable: Record<string, Resp[]>) {
  const queues: Record<string, Resp[]> = {};
  for (const [t, rs] of Object.entries(byTable)) queues[t] = [...rs];
  const next = (t: string): Resp => queues[t]?.shift() ?? { data: null };
  function builder(table: string) {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "in", "order", "limit"]) {
      chain[m] = () => chain;
    }
    chain.then = (resolve: (v: Resp) => unknown) => resolve(next(table));
    return chain;
  }
  return { from: (t: string) => builder(t) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("listWorkspaceStrays", () => {
  it("maps rows and prefers the recorded detail title", async () => {
    createAdminClient.mockResolvedValue(
      makeSupabase({
        workspace_strays: [
          {
            data: [
              {
                id: "s1",
                page_id: "p1",
                entity_type: "page",
                reason: "orphan_no_parent",
                detail: { title: "Lost Page" },
                source: "scan",
                created_at: "2026-06-24T00:00:00Z",
                resolved: false,
              },
            ],
          },
        ],
      }),
    );

    const rows = await listWorkspaceStrays("org-1");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: "s1",
      pageId: "p1",
      reason: "orphan_no_parent",
      title: "Lost Page",
      resolved: false,
    });
  });

  it("falls back to the live page title when detail has none", async () => {
    createAdminClient.mockResolvedValue(
      makeSupabase({
        workspace_strays: [
          {
            data: [
              {
                id: "s2",
                page_id: "p2",
                entity_type: "page",
                reason: "orphan_no_parent",
                detail: {},
                source: "scan",
                created_at: "2026-06-24T00:00:00Z",
                resolved: false,
              },
            ],
          },
        ],
        workspace_pages: [{ data: [{ id: "p2", title: "Recovered Title" }] }],
      }),
    );

    const rows = await listWorkspaceStrays("org-1");
    expect(rows[0].title).toBe("Recovered Title");
  });

  it("returns [] on query error", async () => {
    createAdminClient.mockResolvedValue(
      makeSupabase({ workspace_strays: [{ error: { message: "boom" } }] }),
    );
    expect(await listWorkspaceStrays("org-1")).toEqual([]);
  });

  it("returns [] when the admin client throws (catch path)", async () => {
    createAdminClient.mockRejectedValue(new Error("no client"));
    expect(await listWorkspaceStrays("org-1")).toEqual([]);
    expect(
      await listWorkspaceStrays("org-1", { role: "member", personId: "u1" }),
    ).toEqual([]);
  });

  it("fills in defaults for sparse rows + null page fields (owner view)", async () => {
    createAdminClient.mockResolvedValue(
      makeSupabase({
        workspace_strays: [
          // Sparse row: no page_id (→ no meta lookup), and missing
          // entity_type / reason / source / resolved → every ?? default fires.
          {
            data: [
              {
                id: "sparse",
                page_id: null,
                detail: {},
                created_at: "2026-06-24T00:00:00Z",
              },
              // Row whose page has NULL title + NULL created_by → the page-meta
              // null fallbacks fire, and title resolves to null.
              {
                id: "nulls",
                page_id: "nulltitle",
                entity_type: "page",
                reason: "orphan_no_parent",
                detail: {},
                source: "scan",
                created_at: "2026-06-24T00:00:00Z",
                resolved: false,
              },
            ],
          },
        ],
        workspace_pages: [
          { data: [{ id: "nulltitle", title: null, created_by: null }] },
        ],
      }),
    );

    const rows = await listWorkspaceStrays("org-1", {
      role: "org_owner",
      personId: "owner",
    });
    expect(rows).toHaveLength(2);
    const sparse = rows.find((r) => r.id === "sparse")!;
    expect(sparse).toMatchObject({
      pageId: null,
      entityType: "page", // ?? "page"
      reason: "", // ?? ""
      title: null, // detailTitle ?? meta?.title ?? null
      source: "scan", // ?? "scan"
      resolved: false, // !!undefined
    });
    expect(rows.find((r) => r.id === "nulls")!.title).toBeNull();
  });

  it("a MEMBER sees only strays for pages they authored", async () => {
    createAdminClient.mockResolvedValue(
      makeSupabase({
        workspace_strays: [
          {
            data: [
              { id: "s-mine", page_id: "mine", entity_type: "page", reason: "orphan_no_parent", detail: {}, source: "scan", created_at: "2026-06-24T00:00:00Z", resolved: false },
              { id: "s-theirs", page_id: "theirs", entity_type: "page", reason: "orphan_no_parent", detail: {}, source: "scan", created_at: "2026-06-24T00:00:00Z", resolved: false },
              { id: "s-null", page_id: "nullauthor", entity_type: "page", reason: "orphan_no_parent", detail: {}, source: "scan", created_at: "2026-06-24T00:00:00Z", resolved: false },
            ],
          },
        ],
        workspace_pages: [
          {
            data: [
              { id: "mine", title: "Mine", created_by: "u1" },
              { id: "theirs", title: "Theirs", created_by: "u2" },
              { id: "nullauthor", title: "Imported", created_by: null },
            ],
          },
        ],
      }),
    );

    const rows = await listWorkspaceStrays("org-1", { role: "member", personId: "u1" });
    expect(rows.map((r) => r.pageId)).toEqual(["mine"]);
  });

  it("an ORG_OWNER sees every stray regardless of author (incl. null-author)", async () => {
    createAdminClient.mockResolvedValue(
      makeSupabase({
        workspace_strays: [
          {
            data: [
              { id: "s-mine", page_id: "mine", entity_type: "page", reason: "orphan_no_parent", detail: {}, source: "scan", created_at: "2026-06-24T00:00:00Z", resolved: false },
              { id: "s-theirs", page_id: "theirs", entity_type: "page", reason: "orphan_no_parent", detail: {}, source: "scan", created_at: "2026-06-24T00:00:00Z", resolved: false },
              { id: "s-null", page_id: "nullauthor", entity_type: "page", reason: "orphan_no_parent", detail: {}, source: "scan", created_at: "2026-06-24T00:00:00Z", resolved: false },
            ],
          },
        ],
        workspace_pages: [
          {
            data: [
              { id: "mine", title: "Mine", created_by: "u1" },
              { id: "theirs", title: "Theirs", created_by: "u2" },
              { id: "nullauthor", title: "Imported", created_by: null },
            ],
          },
        ],
      }),
    );

    const rows = await listWorkspaceStrays("org-1", { role: "org_owner", personId: "owner" });
    expect(rows).toHaveLength(3);
  });
});

describe("scanAndCountStrays", () => {
  it("returns the unresolved count from the helper", async () => {
    createAdminClient.mockResolvedValue(makeSupabase({}));
    (getUnresolvedStrayCount as ReturnType<typeof vi.fn>).mockResolvedValue(5);
    expect(await scanAndCountStrays("org-1")).toBe(5);
  });

  it("returns 0 when the admin client throws", async () => {
    createAdminClient.mockRejectedValue(new Error("no client"));
    expect(await scanAndCountStrays("org-1")).toBe(0);
  });

  it("a MEMBER gets the count of only their own authored strays", async () => {
    createAdminClient.mockResolvedValue(
      makeSupabase({
        workspace_strays: [
          {
            data: [
              { id: "s-mine", page_id: "mine", entity_type: "page", reason: "orphan_no_parent", detail: {}, source: "scan", created_at: "2026-06-24T00:00:00Z", resolved: false },
              { id: "s-theirs", page_id: "theirs", entity_type: "page", reason: "orphan_no_parent", detail: {}, source: "scan", created_at: "2026-06-24T00:00:00Z", resolved: false },
            ],
          },
        ],
        workspace_pages: [
          {
            data: [
              { id: "mine", title: "Mine", created_by: "u1" },
              { id: "theirs", title: "Theirs", created_by: "u2" },
            ],
          },
        ],
      }),
    );
    // Member path: count comes from fetchScopedStrays (their rows only), not
    // the owner-only getUnresolvedStrayCount head-count.
    expect(
      await scanAndCountStrays("org-1", { role: "member", personId: "u1" }),
    ).toBe(1);
  });
});
