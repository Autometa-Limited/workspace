import { describe, it, expect, vi, beforeEach } from "vitest";

// Round-trip-shape coverage for the template/row creation paths on the
// cross-region DB (~130ms/hop). Two guarantees that a future edit could
// silently regress without breaking correctness:
//   • applyTemplateToPage batches child-page inserts into ONE multi-row insert
//     (not one INSERT per child), and
//   • createDatabaseRowFromTemplate issues its three independent reads (parent
//     org, template, max position) in PARALLEL, not as three sequential awaits.

const h = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  createAdminClient: vi.fn(),
}));

vi.mock("@/lib/data/common", () => ({
  getCurrentUser: h.getCurrentUser,
  getCurrentUserForOrg: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: h.createAdminClient,
}));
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
    async (
      _f: string,
      _u: boolean,
      _l: string,
      fn: () => Promise<unknown>,
    ) => fn(),
  ),
}));

import {
  applyTemplateToPage,
  createDatabaseRowFromTemplate,
} from "../workspace";

type Resp = { data?: unknown; error?: unknown };
type Op = { table: string; op: string; payload: unknown };

// Sequenced supabase stub. Each table has a queue of responses consumed by the
// terminal (.single/.maybeSingle/await). When `gated`, terminals park their
// resolver until releaseAll() — letting a test observe how many reads were
// *issued* before any resolved (the parallel-vs-sequential discriminator).
function makeSupabase(
  byTable: Record<string, Resp[]>,
  rec: { ops: Op[]; fromCalls: string[] },
  opts: { gated?: boolean } = {},
) {
  const queues: Record<string, Resp[]> = {};
  for (const [t, rs] of Object.entries(byTable)) queues[t] = [...rs];
  const next = (t: string): Resp =>
    queues[t]?.length ? (queues[t].shift() as Resp) : { data: null };

  let released = !opts.gated;
  const parked: Array<() => void> = [];
  const terminal = (table: string): Promise<Resp> =>
    new Promise((resolve) => {
      const fire = () => resolve(next(table));
      if (released) fire();
      else parked.push(fire);
    });
  const releaseAll = () => {
    released = true;
    while (parked.length) (parked.shift() as () => void)();
  };

  function builder(table: string) {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "in", "ilike", "neq", "order", "limit"]) {
      chain[m] = () => chain;
    }
    chain.insert = (p: unknown) => {
      rec.ops.push({ table, op: "insert", payload: p });
      return chain;
    };
    chain.update = (p: unknown) => {
      rec.ops.push({ table, op: "update", payload: p });
      return chain;
    };
    chain.upsert = (p: unknown) => {
      rec.ops.push({ table, op: "upsert", payload: p });
      return chain;
    };
    chain.single = () => terminal(table);
    chain.maybeSingle = () => terminal(table);
    chain.then = (resolve: (v: Resp) => unknown) => terminal(table).then(resolve);
    return chain;
  }
  return {
    from: (t: string) => {
      rec.fromCalls.push(t);
      return builder(t);
    },
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    __releaseAll: releaseAll,
  };
}

const USER = { id: "user-1", name: "U", org_id: "org-cookie", org_name: "Acme" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.getCurrentUser.mockResolvedValue(USER);
});

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("applyTemplateToPage — batched child inserts", () => {
  it("inserts N child pages in ONE multi-row insert, not one per child", async () => {
    const rec = { ops: [] as Op[], fromCalls: [] as string[] };
    const supabase = makeSupabase(
      {
        workspace_pages: [
          { data: { id: "page-1", org_id: "org-real", icon: null } }, // page read
          { error: null }, // content update
          { error: null }, // child batch insert
        ],
        workspace_templates: [
          {
            data: {
              content: [],
              icon: null,
              child_pages: [
                { title: "A" },
                { title: "B" },
                { title: "C" },
              ],
            },
          },
        ],
      },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const ok = await applyTemplateToPage("page-1", "tpl-1");
    expect(ok).toBe(true);

    const inserts = rec.ops.filter(
      (o) => o.table === "workspace_pages" && o.op === "insert",
    );
    expect(inserts).toHaveLength(1);
    expect(inserts[0].payload).toHaveLength(3);
    // org_id inherited from the PAGE's real org, not the cookie org.
    expect((inserts[0].payload as { org_id: string }[])[0].org_id).toBe(
      "org-real",
    );
  });
});

describe("createDatabaseRowFromTemplate — parallel reads", () => {
  it("issues parent-org, template, and max-position reads in parallel", async () => {
    const rec = { ops: [] as Op[], fromCalls: [] as string[] };
    const supabase = makeSupabase(
      {
        workspace_pages: [
          { data: { org_id: "org-real" } }, // parent org (parallel #1)
          { data: { position: 5 } }, // max position (parallel #3)
          { data: { id: "row-new", org_id: "org-real" } }, // row insert
        ],
        workspace_templates: [
          {
            data: {
              name: "T",
              icon: null,
              content: [],
              default_properties: {},
              child_pages: [],
            },
          },
        ],
      },
      rec,
      { gated: true },
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const p = createDatabaseRowFromTemplate("db-1", "tpl-1");
    // Let getCurrentUser + createAdminClient settle and the Promise.all fan out,
    // but keep every terminal parked (gated) so nothing resolves yet.
    await flush();

    // Parallel issue: all three reads already dispatched before any resolved.
    // A sequential rewrite would have issued only the first read by now.
    expect(rec.fromCalls).toEqual([
      "workspace_pages",
      "workspace_templates",
      "workspace_pages",
    ]);

    supabase.__releaseAll();
    const row = await p;
    expect(row).not.toBeNull();
    expect((row as { id: string }).id).toBe("row-new");
  });
});
