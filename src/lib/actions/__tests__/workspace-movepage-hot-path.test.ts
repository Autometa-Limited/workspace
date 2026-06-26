import { describe, it, expect, vi, beforeEach } from "vitest";

// movePage's cycle guard used to walk parent_id up the tree one query per hop
// (up to 64 sequential cross-region round-trips). It now resolves the whole
// ancestor chain in ONE get_page_ancestors RPC. These tests pin both the
// correctness (self-drop + cycle rejected, valid move proceeds) AND the
// round-trip shape (exactly one RPC, never a per-hop walk).

const h = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  createAdminClient: vi.fn(),
}));
vi.mock("@/lib/data/common", () => ({
  getCurrentUser: h.getCurrentUser,
  getCurrentUserForOrg: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: h.createAdminClient }));
vi.mock("@/lib/workspace/notify", () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
  sendWorkspaceAlert: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));
vi.mock("@/lib/migration-flags", () => ({
  isFlagEnabled: vi.fn().mockResolvedValue(false),
  trackMigrationCall: vi.fn(
    async (_f: string, _u: boolean, _l: string, fn: () => Promise<unknown>) =>
      fn(),
  ),
}));

import { movePage } from "../workspace";

type Resp = { data?: unknown; error?: unknown };
type Op = { table: string; op: string; payload: unknown };
type RpcCall = { fn: string; args: unknown };

function makeSupabase(
  byTable: Record<string, Resp[]>,
  rpcResp: Resp,
  rec: { ops: Op[]; rpc: RpcCall[] },
) {
  const queues: Record<string, Resp[]> = {};
  for (const [t, rs] of Object.entries(byTable)) queues[t] = [...rs];
  const next = (t: string): Resp =>
    queues[t]?.length ? (queues[t].shift() as Resp) : { data: null };

  function builder(table: string) {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "order", "limit"]) chain[m] = () => chain;
    chain.update = (p: unknown) => {
      rec.ops.push({ table, op: "update", payload: p });
      return chain;
    };
    chain.insert = (p: unknown) => {
      rec.ops.push({ table, op: "insert", payload: p });
      return chain;
    };
    chain.single = async () => next(table);
    chain.maybeSingle = async () => next(table);
    chain.then = (resolve: (v: Resp) => unknown) => resolve(next(table));
    return chain;
  }
  return {
    from: (t: string) => builder(t),
    rpc: async (fn: string, args: unknown) => {
      rec.rpc.push({ fn, args });
      return rpcResp;
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.getCurrentUser.mockResolvedValue({ id: "u1", org_id: "org-1", role: "member" });
});

describe("movePage cycle guard", () => {
  it("rejects a cycle (pageId in newParent's ancestry) via one RPC, no update", async () => {
    const rec = { ops: [] as Op[], rpc: [] as RpcCall[] };
    const supabase = makeSupabase(
      { workspace_pages: [{ data: { org_id: "org-1" } }] }, // resolvePageOrgId
      { data: [{ id: "parent-1" }, { id: "page-1" }, { id: "root" }] }, // page-1 is an ancestor
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const ok = await movePage("page-1", "parent-1");
    expect(ok).toBe(false);
    // Exactly one ancestor RPC, with the right args, and NO write happened.
    expect(rec.rpc).toHaveLength(1);
    expect(rec.rpc[0]).toEqual({
      fn: "get_page_ancestors",
      args: { p_page_id: "parent-1", p_org_id: "org-1" },
    });
    expect(rec.ops.find((o) => o.op === "update")).toBeUndefined();
  });

  it("rejects a direct self-drop without touching the DB ancestry walk", async () => {
    const rec = { ops: [] as Op[], rpc: [] as RpcCall[] };
    const supabase = makeSupabase(
      { workspace_pages: [{ data: { org_id: "org-1" } }] },
      { data: [] },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const ok = await movePage("page-1", "page-1");
    expect(ok).toBe(false);
    expect(rec.rpc).toHaveLength(0); // short-circuits before the RPC
    expect(rec.ops.find((o) => o.op === "update")).toBeUndefined();
  });

  it("allows a valid move (no cycle) and writes the new parent + position", async () => {
    const rec = { ops: [] as Op[], rpc: [] as RpcCall[] };
    const supabase = makeSupabase(
      {
        workspace_pages: [
          { data: { org_id: "org-1" } }, // resolvePageOrgId
          { data: { position: 2 } }, // max position in target
          { error: null }, // update
          { data: { id: "parent-1", content: [], page_type: "database" } }, // parent (db → skip auto-append)
        ],
      },
      { data: [{ id: "parent-1" }, { id: "root" }] }, // no page-1 → no cycle
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const ok = await movePage("page-1", "parent-1");
    expect(ok).toBe(true);
    expect(rec.rpc).toHaveLength(1);
    const upd = rec.ops.find((o) => o.op === "update");
    expect(upd?.payload).toMatchObject({ parent_id: "parent-1", position: 3 });
  });
});
