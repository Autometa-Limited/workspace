import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/workspace/active-org", () => ({
  resolveWorkspaceOrg: vi.fn().mockResolvedValue({ id: "org-1" }),
}));
const createAdminClient = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => createAdminClient(),
}));

import { resolveStrayAction } from "../strays";

type Resp = { error?: unknown };
type Call = { op: string; col?: string; val?: unknown; values?: unknown };

function makeSupabase(resp: Resp, calls: Call[]) {
  const chain: Record<string, unknown> = {};
  chain.update = (values: unknown) => {
    calls.push({ op: "update", values });
    return chain;
  };
  chain.eq = (col: string, val: unknown) => {
    calls.push({ op: "eq", col, val });
    return chain;
  };
  chain.then = (resolve: (v: Resp) => unknown) => resolve(resp);
  return { from: () => chain };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("resolveStrayAction", () => {
  it("marks the stray resolved, scoped by id AND org_id", async () => {
    const calls: Call[] = [];
    createAdminClient.mockResolvedValue(makeSupabase({ error: null }, calls));

    const ok = await resolveStrayAction("s1");
    expect(ok).toBe(true);

    const update = calls.find((c) => c.op === "update");
    expect(update?.values).toMatchObject({ resolved: true });
    // both the id and the org filter must be applied
    expect(calls.filter((c) => c.op === "eq").map((c) => c.col)).toEqual([
      "id",
      "org_id",
    ]);
    expect(calls.find((c) => c.col === "id")?.val).toBe("s1");
    expect(calls.find((c) => c.col === "org_id")?.val).toBe("org-1");
  });

  it("returns false on empty id without touching the db", async () => {
    expect(await resolveStrayAction("")).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("returns false when the update errors", async () => {
    createAdminClient.mockResolvedValue(
      makeSupabase({ error: { message: "boom" } }, []),
    );
    expect(await resolveStrayAction("s1")).toBe(false);
  });
});
