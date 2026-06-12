import { describe, it, expect, vi, beforeEach } from "vitest";

const { createAdminClientMock, revalidatePathMock } = vi.hoisted(() => ({
  createAdminClientMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: createAdminClientMock,
  createClient: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));

import { getCustomFieldDefinitionsForPipeline } from "../pipelines";

type Call = [string, unknown[]];

// Chainable Supabase mock that records the filter calls so we can assert how
// the query was scoped. The whole chain is thenable (resolves `resp`), so
// `await query.order(...)` works regardless of which filters were chained.
function makeSupabase(resp: { data?: unknown; error?: unknown }, calls: Call[]) {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "or", "is", "order"]) {
    chain[m] = (...args: unknown[]) => {
      calls.push([m, args]);
      return chain;
    };
  }
  chain.then = (resolve: (v: unknown) => unknown) => resolve(resp);
  return {
    from: (t: string) => {
      calls.push(["from", [t]]);
      return chain;
    },
  };
}

beforeEach(() => {
  createAdminClientMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getCustomFieldDefinitionsForPipeline", () => {
  it("includes team-wide AND this pipeline's fields when a pipeline is given", async () => {
    const calls: Call[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase({ data: [{ id: "f1" }], error: null }, calls),
    );

    const out = await getCustomFieldDefinitionsForPipeline("team-1", "pipe-1");

    expect(out).toEqual([{ id: "f1" }]);
    // scoped to the team
    expect(calls).toContainEqual(["eq", ["team_id", "team-1"]]);
    // team-wide (null) OR this pipeline
    expect(calls).toContainEqual([
      "or",
      ["pipeline_id.is.null,pipeline_id.eq.pipe-1"],
    ]);
    // must NOT hard-filter to null-only
    expect(calls.find((c) => c[0] === "is")).toBeUndefined();
  });

  it("returns only team-wide fields when the item has no pipeline", async () => {
    const calls: Call[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase({ data: [], error: null }, calls),
    );

    await getCustomFieldDefinitionsForPipeline("team-1", null);

    expect(calls).toContainEqual(["is", ["pipeline_id", null]]);
    expect(calls.find((c) => c[0] === "or")).toBeUndefined();
  });

  it("returns [] on a query error", async () => {
    const calls: Call[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase({ data: null, error: { message: "boom" } }, calls),
    );
    const out = await getCustomFieldDefinitionsForPipeline("team-1", "pipe-1");
    expect(out).toEqual([]);
  });
});
