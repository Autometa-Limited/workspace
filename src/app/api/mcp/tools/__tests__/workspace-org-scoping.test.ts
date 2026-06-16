import { describe, it, expect, vi, beforeEach } from "vitest";

// Same module stubs as workspace.test.ts so importing ../workspace doesn't try
// to reach migration-flags / liveblocks at import or call time.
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

vi.mock("@/lib/workspace/liveblocks-rooms", () => ({
  deleteLiveblocksRoomsForPage: vi
    .fn()
    .mockResolvedValue({ deleted: [], skipped_active: [] }),
}));

import {
  updateDatabaseProperty,
  deleteDatabaseProperty,
  updateDatabaseView,
  deleteDatabaseView,
  listPageComments,
  createPageComment,
  resolvePageComment,
  deletePageComment,
  getPageCommentCount,
  updatePageComment,
} from "../workspace";
import type { UserContext } from "../types";

// ---------------------------------------------------------------------------
// Fake Supabase, extended from the workspace.test.ts idiom. In addition to the
// chainable surface, this records every .eq(field,value) call and every
// insert/update/delete payload so the org-scoping assertions can inspect them.
//
// Responses are per-table (byTable[table]). The same resp object serves
// .single(), .maybeSingle(), an awaited builder (.then), and the {count} path.
// ---------------------------------------------------------------------------
type Resp = { data?: unknown; error?: unknown; count?: number };

type EqCall = { table: string; field: string; value: unknown };
type OpCall = { table: string; op: string; payload: unknown };

function makeSupabase(
  byTable: Record<string, Resp>,
  recorder?: { eqs: EqCall[]; ops: OpCall[] },
) {
  function builder(table: string) {
    const resp: Resp = byTable[table] ?? { data: null };
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "is", "neq", "ilike", "order", "limit"]) {
      chain[m] = () => chain;
    }
    chain.eq = (field: string, value: unknown) => {
      recorder?.eqs.push({ table, field, value });
      return chain;
    };
    chain.insert = (payload: unknown) => {
      recorder?.ops.push({ table, op: "insert", payload });
      return chain;
    };
    chain.update = (payload: unknown) => {
      recorder?.ops.push({ table, op: "update", payload });
      return chain;
    };
    chain.delete = () => {
      recorder?.ops.push({ table, op: "delete", payload: null });
      return chain;
    };
    chain.single = async () => resp;
    chain.maybeSingle = async () => resp;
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
} as UserContext;

const ORG_GATE_ERROR = "Database not found or not accessible";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

// ===========================================================================
// FIX 1 — org gate resolves via workspace_database_id, not database_id.
// isPropertyInOrg/isViewInOrg: read prop/view.workspace_database_id, then
// check workspace_databases.id row's org_id === ctx.orgId.
// ===========================================================================
describe("FIX 1: database property/view org gate via workspace_database_id", () => {
  it("update_database_property SUCCEEDS when the wsdb row is in the caller's org", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      {
        // gate maybeSingle + update().select().single() both read this table.
        database_properties: {
          data: { id: "prop-1", workspace_database_id: "wsdb-1", name: "Renamed" },
        },
        workspace_databases: { data: { id: "wsdb-1", org_id: "org-1" } },
      },
      rec,
    );

    // name-only update keeps it to the single update round trip (no type/options
    // validation path, which would issue an extra database_properties read).
    const res = await updateDatabaseProperty(
      { property_id: "prop-1", name: "Renamed" },
      ctx,
      supabase as never,
    );

    expect(res.error).not.toBe(ORG_GATE_ERROR);
    expect(res.error).toBeUndefined();
    // The update was actually attempted on database_properties.
    expect(
      rec.ops.find(
        (o) => o.table === "database_properties" && o.op === "update",
      ),
    ).toBeDefined();
  });

  it("update_database_property FAILS with ORG_GATE_ERROR when wsdb is another org", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      {
        database_properties: {
          data: { id: "prop-1", workspace_database_id: "wsdb-1" },
        },
        workspace_databases: { data: { id: "wsdb-1", org_id: "org-2" } },
      },
      rec,
    );

    const res = await updateDatabaseProperty(
      { property_id: "prop-1", name: "Renamed" },
      ctx,
      supabase as never,
    );

    expect(res.error).toBe(ORG_GATE_ERROR);
    expect(
      rec.ops.find(
        (o) => o.table === "database_properties" && o.op === "update",
      ),
    ).toBeUndefined();
  });

  it("delete_database_property SUCCEEDS when the wsdb row is in the caller's org", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      {
        database_properties: {
          data: { id: "prop-1", workspace_database_id: "wsdb-1" },
        },
        workspace_databases: { data: { id: "wsdb-1", org_id: "org-1" } },
      },
      rec,
    );

    const res = await deleteDatabaseProperty(
      { property_id: "prop-1" },
      ctx,
      supabase as never,
    );

    expect(res.error).toBeUndefined();
    expect(res.data).toEqual({ deleted: true });
    expect(
      rec.ops.find(
        (o) => o.table === "database_properties" && o.op === "delete",
      ),
    ).toBeDefined();
  });

  it("delete_database_property FAILS with ORG_GATE_ERROR when wsdb is another org", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      {
        database_properties: {
          data: { id: "prop-1", workspace_database_id: "wsdb-1" },
        },
        workspace_databases: { data: { id: "wsdb-1", org_id: "org-2" } },
      },
      rec,
    );

    const res = await deleteDatabaseProperty(
      { property_id: "prop-1" },
      ctx,
      supabase as never,
    );

    expect(res.error).toBe(ORG_GATE_ERROR);
    expect(
      rec.ops.find(
        (o) => o.table === "database_properties" && o.op === "delete",
      ),
    ).toBeUndefined();
  });

  it("update_database_view SUCCEEDS when the wsdb row is in the caller's org", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      {
        database_views: {
          data: { id: "view-1", workspace_database_id: "wsdb-1", name: "Board" },
        },
        workspace_databases: { data: { id: "wsdb-1", org_id: "org-1" } },
      },
      rec,
    );

    const res = await updateDatabaseView(
      { view_id: "view-1", name: "Board" },
      ctx,
      supabase as never,
    );

    expect(res.error).not.toBe(ORG_GATE_ERROR);
    expect(res.error).toBeUndefined();
    expect(
      rec.ops.find((o) => o.table === "database_views" && o.op === "update"),
    ).toBeDefined();
  });

  it("update_database_view FAILS with ORG_GATE_ERROR when wsdb is another org", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      {
        database_views: {
          data: { id: "view-1", workspace_database_id: "wsdb-1" },
        },
        workspace_databases: { data: { id: "wsdb-1", org_id: "org-2" } },
      },
      rec,
    );

    const res = await updateDatabaseView(
      { view_id: "view-1", name: "Board" },
      ctx,
      supabase as never,
    );

    expect(res.error).toBe(ORG_GATE_ERROR);
    expect(
      rec.ops.find((o) => o.table === "database_views" && o.op === "update"),
    ).toBeUndefined();
  });

  it("delete_database_view SUCCEEDS when the wsdb row is in the caller's org", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      {
        database_views: {
          data: { id: "view-1", workspace_database_id: "wsdb-1" },
        },
        workspace_databases: { data: { id: "wsdb-1", org_id: "org-1" } },
      },
      rec,
    );

    const res = await deleteDatabaseView(
      { view_id: "view-1" },
      ctx,
      supabase as never,
    );

    expect(res.error).toBeUndefined();
    expect(res.data).toEqual({ deleted: true });
    expect(
      rec.ops.find((o) => o.table === "database_views" && o.op === "delete"),
    ).toBeDefined();
  });

  it("delete_database_view FAILS with ORG_GATE_ERROR when wsdb is another org", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      {
        database_views: {
          data: { id: "view-1", workspace_database_id: "wsdb-1" },
        },
        workspace_databases: { data: { id: "wsdb-1", org_id: "org-2" } },
      },
      rec,
    );

    const res = await deleteDatabaseView(
      { view_id: "view-1" },
      ctx,
      supabase as never,
    );

    expect(res.error).toBe(ORG_GATE_ERROR);
    expect(
      rec.ops.find((o) => o.table === "database_views" && o.op === "delete"),
    ).toBeUndefined();
  });
});

// ===========================================================================
// FIX 2 — all six page-comment handlers scope block_comments by org_id.
// ===========================================================================
describe("FIX 2: page-comment handlers scope block_comments by org_id", () => {
  const hasOrgEq = (rec: { eqs: EqCall[] }) =>
    rec.eqs.some(
      (e) =>
        e.table === "block_comments" &&
        e.field === "org_id" &&
        e.value === "org-1",
    );

  it("listPageComments filters block_comments by org_id", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      { block_comments: { data: [] } },
      rec,
    );
    const res = await listPageComments(
      { page_id: "page-1" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(hasOrgEq(rec)).toBe(true);
  });

  it("createPageComment filters/scopes block_comments by org_id (insert payload carries org_id)", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      { block_comments: { data: { id: "c-1" } } },
      rec,
    );
    const res = await createPageComment(
      { page_id: "page-1", content: "hi" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    const insert = rec.ops.find(
      (o) => o.table === "block_comments" && o.op === "insert",
    );
    expect(insert).toBeDefined();
    expect(insert?.payload).toMatchObject({ org_id: "org-1" });
  });

  it("resolvePageComment filters block_comments by org_id", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      { block_comments: { data: { id: "c-1", resolved: true } } },
      rec,
    );
    const res = await resolvePageComment(
      { comment_id: "c-1", resolved: true },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(hasOrgEq(rec)).toBe(true);
  });

  it("deletePageComment filters block_comments by org_id", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      { block_comments: { data: [{ id: "c-1" }] } },
      rec,
    );
    const res = await deletePageComment(
      { comment_id: "c-1" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(hasOrgEq(rec)).toBe(true);
  });

  it("getPageCommentCount filters block_comments by org_id", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      { block_comments: { count: 3 } },
      rec,
    );
    const res = await getPageCommentCount(
      { page_id: "page-1" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(res.data).toEqual({ count: 3 });
    expect(hasOrgEq(rec)).toBe(true);
  });

  it("updatePageComment filters block_comments by org_id", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      { block_comments: { data: { id: "c-1" } } },
      rec,
    );
    const res = await updatePageComment(
      { comment_id: "c-1", content: "edited" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(hasOrgEq(rec)).toBe(true);
  });
});

// ===========================================================================
// FIX 2 — createPageComment author_id override is org-validated, with fallback.
// ===========================================================================
describe("FIX 2: createPageComment author_id override is org-scoped with fallback", () => {
  it("looks up people by id + org_id and uses the override when found", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      {
        people: { data: { id: "author-9" } },
        block_comments: { data: { id: "c-1" } },
      },
      rec,
    );
    const res = await createPageComment(
      { page_id: "page-1", content: "hi", author_id: "author-9" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    // people lookup was scoped by both id and org_id.
    expect(
      rec.eqs.some(
        (e) => e.table === "people" && e.field === "id" && e.value === "author-9",
      ),
    ).toBe(true);
    expect(
      rec.eqs.some(
        (e) =>
          e.table === "people" && e.field === "org_id" && e.value === "org-1",
      ),
    ).toBe(true);
    const insert = rec.ops.find(
      (o) => o.table === "block_comments" && o.op === "insert",
    );
    expect((insert?.payload as { author_id: string }).author_id).toBe(
      "author-9",
    );
  });

  it("falls back to ctx.personId when the override person isn't in the org", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      {
        // person lookup returns null → override rejected
        people: { data: null },
        block_comments: { data: { id: "c-1" } },
      },
      rec,
    );
    const res = await createPageComment(
      { page_id: "page-1", content: "hi", author_id: "author-from-other-org" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    const insert = rec.ops.find(
      (o) => o.table === "block_comments" && o.op === "insert",
    );
    expect((insert?.payload as { author_id: string }).author_id).toBe(
      "person-1",
    );
  });
});

// ===========================================================================
// FIX 2 — delete/update return the real outcome on a 0-row (org-mismatch) match.
// ===========================================================================
describe("FIX 2: delete/update report real outcome on no-row match", () => {
  it("deletePageComment returns an error (not deleted:true) when no row matched", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      { block_comments: { data: [] } },
      rec,
    );
    const res = await deletePageComment(
      { comment_id: "c-1" },
      ctx,
      supabase as never,
    );
    expect(res.data).toBeUndefined();
    expect(res.error).toMatch(/not found|not its author/i);
  });

  it("deletePageComment returns deleted:true when a row matched", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      { block_comments: { data: [{ id: "c-1" }] } },
      rec,
    );
    const res = await deletePageComment(
      { comment_id: "c-1" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(res.data).toEqual({ deleted: true });
  });

  it("updatePageComment returns an error when maybeSingle resolves null", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      { block_comments: { data: null } },
      rec,
    );
    const res = await updatePageComment(
      { comment_id: "c-1", content: "edited" },
      ctx,
      supabase as never,
    );
    expect(res.data).toBeUndefined();
    expect(res.error).toMatch(/not found|not its author/i);
  });

  it("updatePageComment returns the row when maybeSingle resolves a row", async () => {
    const rec = { eqs: [] as EqCall[], ops: [] as OpCall[] };
    const supabase = makeSupabase(
      { block_comments: { data: { id: "c-1", content: [] } } },
      rec,
    );
    const res = await updatePageComment(
      { comment_id: "c-1", content: "edited" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(res.data).toEqual({ id: "c-1", content: [] });
  });
});
