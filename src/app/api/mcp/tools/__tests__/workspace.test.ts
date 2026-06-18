import { describe, it, expect, vi, beforeEach } from "vitest";

// searchWorkspace consults DB-backed migration flags + writes a metrics row.
// Neither has a Supabase URL in vitest, so stub the module: flag OFF (legacy
// ILIKE path) and trackMigrationCall as a pass-through that just runs the impl.
vi.mock("@/lib/migration-flags", () => ({
  isFlagEnabled: vi.fn().mockResolvedValue(false),
  trackMigrationCall: vi.fn(
    async (
      _flag: string,
      _used: boolean,
      _label: string,
      fn: () => Promise<unknown>,
    ) => fn(),
  ),
}));

// updateWorkspacePage / createPageFromTemplate flush Liveblocks rooms after a
// content write. No Liveblocks server in vitest — stub to a no-op result.
vi.mock("@/lib/workspace/liveblocks-rooms", () => ({
  deleteLiveblocksRoomsForPage: vi
    .fn()
    .mockResolvedValue({ deleted: [], skipped_active: [] }),
}));

import { executeTool, toolDefinitions } from "../index";
import {
  listTeamspaces,
  createTeamspace,
  updateTeamspace,
  listWorkspacePages,
} from "../workspace";
import type { UserContext, ToolResult } from "../types";

// ---------------------------------------------------------------------------
// Fake Supabase: a chainable query builder returning one response per table.
// Mirrors the PostgREST surface the handlers touch: select/eq/is/order/limit/
// neq/ilike/insert/update/delete are chainable; single/maybeSingle/then resolve
// the response; insert/update payloads are recorded into `captured`.
// ---------------------------------------------------------------------------
type Resp = { data: unknown; error?: unknown; count?: number };

function makeSupabase(
  byTable: Record<string, Resp>,
  captured?: { table: string; op: string; payload: unknown }[],
) {
  function builder(table: string) {
    const resp: Resp = byTable[table] ?? { data: null };
    const chain: Record<string, unknown> = {};
    for (const m of [
      "select",
      "eq",
      "is",
      "neq",
      "ilike",
      "order",
      "limit",
    ]) {
      chain[m] = () => chain;
    }
    chain.insert = (payload: unknown) => {
      captured?.push({ table, op: "insert", payload });
      return chain;
    };
    chain.update = (payload: unknown) => {
      captured?.push({ table, op: "update", payload });
      return chain;
    };
    chain.delete = () => {
      captured?.push({ table, op: "delete", payload: null });
      return chain;
    };
    chain.single = async () => resp;
    chain.maybeSingle = async () => resp;
    // Awaiting the builder directly (no single/maybeSingle) resolves the resp.
    chain.then = (resolve: (v: Resp) => unknown) => resolve(resp);
    return chain;
  }
  return { from: (t: string) => builder(t), rpc: vi.fn() };
}

const ctx: UserContext = {
  personId: "person-1",
  orgId: "org-1",
  role: "org_owner",
  teamIds: ["team-1"],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

// ===========================================================================
// 1. Registry + dispatcher
// ===========================================================================
describe("workspace MCP registry + dispatcher", () => {
  it("exposes the expected workspace tool names, all in the Workspace category", () => {
    const names = toolDefinitions.map((t) => t.name);
    // Representative slice across teamspaces / pages / db / comments / templates.
    for (const expected of [
      "list_teamspaces",
      "create_teamspace",
      "list_workspace_pages",
      "create_workspace_page",
      "search_workspace",
      "list_database_rows",
      "create_database_row",
      "list_page_comments",
      "create_page_comment",
      "list_templates",
      "create_page_from_template",
    ]) {
      expect(names).toContain(expected);
    }
    // It's a workspace-only surface — no OKR tools leak in.
    expect(names).not.toContain("list_tasks");
    expect(names).not.toContain("create_sprint");
    expect(toolDefinitions.every((t) => t.category === "Workspace")).toBe(true);
  });

  it("routes a known tool name to its handler", async () => {
    const supabase = makeSupabase({
      workspace_teamspaces: { data: [{ id: "ts-1", name: "Production" }] },
    });
    const res = await executeTool(
      "list_teamspaces",
      {},
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(res.data).toEqual([{ id: "ts-1", name: "Production" }]);
  });

  it("returns an error (does not throw) for an unknown tool name", async () => {
    const supabase = makeSupabase({});
    const res = await executeTool(
      "does_not_exist",
      {},
      ctx,
      supabase as never,
    );
    expect(res.error).toMatch(/unknown tool/i);
    expect(res.data).toBeUndefined();
  });

  it("strips the stray orgSlug routing hint before dispatching to a handler", async () => {
    const captured: { table: string; op: string; payload: unknown }[] = [];
    const supabase = makeSupabase(
      {
        workspace_teamspaces: { data: { id: "ts-9", name: "BD" } },
      },
      captured,
    );
    const args: Record<string, unknown> = { name: "BD", orgSlug: "acme" };
    await executeTool("create_teamspace", args, ctx, supabase as never);
    expect("orgSlug" in args).toBe(false);
    const insert = captured.find((c) => c.op === "insert");
    expect(insert?.payload).not.toHaveProperty("orgSlug");
  });
});

// ===========================================================================
// 2. Representative READ tools
// ===========================================================================
describe("workspace READ tools", () => {
  it("list_teamspaces returns the org's teamspaces", async () => {
    const rows = [
      { id: "ts-1", name: "Production", position: 0 },
      { id: "ts-2", name: "BD", position: 1 },
    ];
    const supabase = makeSupabase({ workspace_teamspaces: { data: rows } });
    const res: ToolResult = await listTeamspaces({}, ctx, supabase as never);
    expect(res.error).toBeUndefined();
    expect(res.data).toEqual(rows);
  });

  it("list_workspace_pages returns the mapped page rows", async () => {
    const rows = [
      { id: "p1", title: "Roadmap", page_type: "page", is_archived: false },
      { id: "p2", title: "Specs DB", page_type: "database", is_archived: false },
    ];
    const supabase = makeSupabase({ workspace_pages: { data: rows } });
    const res = await listWorkspacePages(
      { teamspace_id: "ts-1" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(res.data).toEqual(rows);
  });
});

// ===========================================================================
// 3. Representative WRITE tool
// ===========================================================================
describe("workspace WRITE tools", () => {
  it("create_teamspace inserts with org_id + computed next position and returns the row", async () => {
    const captured: { table: string; op: string; payload: unknown }[] = [];
    const created = { id: "ts-new", name: "Growth", position: 3, icon: "🚀" };
    // createTeamspace first runs a max-position probe (await of .limit(),
    // returns an array) then insert().select().single() (returns the row).
    // A single per-table resp can't serve both shapes, so use a builder that
    // returns the probe array before the insert and the created row after.
    const supabase = makeProbeThenInsertSupabase(
      [{ position: 2 }], // highest existing position is 2 → next is 3
      created,
      "workspace_teamspaces",
      captured,
    );

    const res = await createTeamspace(
      { name: "Growth", icon: "🚀" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(res.data).toEqual(created);

    const insert = captured.find((c) => c.op === "insert");
    expect(insert?.table).toBe("workspace_teamspaces");
    expect(insert?.payload).toMatchObject({
      org_id: "org-1",
      name: "Growth",
      icon: "🚀",
      position: 3,
    });
  });

  it("create_teamspace rejects a missing name without writing", async () => {
    const captured: { table: string; op: string; payload: unknown }[] = [];
    const supabase = makeSupabase({}, captured);
    const res = await createTeamspace({}, ctx, supabase as never);
    expect(res.error).toMatch(/missing name/i);
    expect(captured.find((c) => c.op === "insert")).toBeUndefined();
  });

  it("update_teamspace patches name + icon scoped to the org, and stores the icon string verbatim", async () => {
    const captured: { table: string; op: string; payload: unknown }[] = [];
    const updated = {
      id: "ts-1",
      name: "Renamed",
      icon: "icon:Rocket:blue:regular",
    };
    const supabase = makeSupabase(
      { workspace_teamspaces: { data: updated } },
      captured,
    );
    const res = await updateTeamspace(
      { teamspace_id: "ts-1", name: "Renamed", icon: "icon:Rocket:blue:regular" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(res.data).toEqual(updated);
    const update = captured.find((c) => c.op === "update");
    expect(update?.table).toBe("workspace_teamspaces");
    // The icon:Name:color:weight string is scalar — stored exactly as given.
    expect(update?.payload).toEqual({
      name: "Renamed",
      icon: "icon:Rocket:blue:regular",
    });
  });

  it("update_teamspace never accepts ACL fields (visibility/team_id are dropped)", async () => {
    const captured: { table: string; op: string; payload: unknown }[] = [];
    const supabase = makeSupabase(
      { workspace_teamspaces: { data: { id: "ts-1", name: "X" } } },
      captured,
    );
    await updateTeamspace(
      {
        teamspace_id: "ts-1",
        name: "X",
        visibility: "public",
        team_id: "team-9",
      } as Record<string, unknown>,
      ctx,
      supabase as never,
    );
    const update = captured.find((c) => c.op === "update");
    expect(update?.payload).not.toHaveProperty("visibility");
    expect(update?.payload).not.toHaveProperty("team_id");
  });

  it("update_teamspace clears the icon when passed null", async () => {
    const captured: { table: string; op: string; payload: unknown }[] = [];
    const supabase = makeSupabase(
      { workspace_teamspaces: { data: { id: "ts-1", icon: null } } },
      captured,
    );
    await updateTeamspace(
      { teamspace_id: "ts-1", icon: null },
      ctx,
      supabase as never,
    );
    const update = captured.find((c) => c.op === "update");
    expect(update?.payload).toEqual({ icon: null });
  });

  it("update_teamspace rejects a missing teamspace_id and an empty patch without writing", async () => {
    const captured: { table: string; op: string; payload: unknown }[] = [];
    const supabase = makeSupabase({}, captured);

    const noId = await updateTeamspace({ name: "X" }, ctx, supabase as never);
    expect(noId.error).toMatch(/missing teamspace_id/i);

    const empty = await updateTeamspace(
      { teamspace_id: "ts-1" },
      ctx,
      supabase as never,
    );
    expect(empty.error).toMatch(/nothing to update/i);
    expect(captured.find((c) => c.op === "update")).toBeUndefined();
  });
});

// A builder that serves a position-probe SELECT (awaited array) first, then an
// insert().select().single() returning the created row — both on one table.
function makeProbeThenInsertSupabase(
  probeRows: unknown[],
  created: unknown,
  table: string,
  captured: { table: string; op: string; payload: unknown }[],
) {
  function builder(t: string) {
    const isTarget = t === table;
    let didInsert = false;
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "neq", "ilike", "order", "limit"]) {
      chain[m] = () => chain;
    }
    chain.insert = (payload: unknown) => {
      didInsert = true;
      captured.push({ table: t, op: "insert", payload });
      return chain;
    };
    chain.update = (payload: unknown) => {
      captured.push({ table: t, op: "update", payload });
      return chain;
    };
    chain.delete = () => {
      captured.push({ table: t, op: "delete", payload: null });
      return chain;
    };
    chain.single = async () => ({ data: isTarget ? created : null });
    chain.maybeSingle = async () => ({ data: isTarget ? created : null });
    // The position probe is awaited without single() → resolves the array.
    chain.then = (resolve: (v: Resp) => unknown) =>
      resolve({ data: didInsert || !isTarget ? null : probeRows });
    return chain;
  }
  return { from: (t: string) => builder(t), rpc: vi.fn() };
}

// ===========================================================================
// 4. Error path — supabase returns an error → handler returns {error}, no throw
// ===========================================================================
describe("workspace tools error path", () => {
  it("list_teamspaces surfaces the supabase error message instead of throwing", async () => {
    const supabase = makeSupabase({
      workspace_teamspaces: {
        data: null,
        error: { message: "permission denied for table workspace_teamspaces" },
      },
    });
    const res = await listTeamspaces({}, ctx, supabase as never);
    expect(res.data).toBeUndefined();
    expect(res.error).toBe("permission denied for table workspace_teamspaces");
  });

  it("list_workspace_pages surfaces a query error as {error}", async () => {
    const supabase = makeSupabase({
      workspace_pages: { data: null, error: { message: "boom" } },
    });
    const res = await listWorkspacePages({}, ctx, supabase as never);
    expect(res.error).toBe("boom");
  });
});
