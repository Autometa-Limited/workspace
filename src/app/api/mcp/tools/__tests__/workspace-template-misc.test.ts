import { describe, it, expect, vi, beforeEach } from "vitest";

// createPageFromTemplate / archiveWorkspacePage flush Liveblocks rooms after a
// content write. No Liveblocks server in vitest — stub to a no-op result.
vi.mock("@/lib/workspace/liveblocks-rooms", () => ({
  deleteLiveblocksRoomsForPage: vi
    .fn()
    .mockResolvedValue({ deleted: [], skipped_active: [] }),
}));

// Some workspace handlers consult DB-backed migration flags + write a metrics
// row. Neither works in vitest — stub: flag OFF, trackMigrationCall pass-through.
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

import {
  createPageFromTemplate,
  createTeamspace,
  archiveWorkspacePage,
  deleteDatabaseProperty,
} from "../workspace";
import type { UserContext } from "../types";

type Capture = { table: string; op: string; payload: unknown };
type Resp = { data: unknown; error?: unknown };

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

// ---------------------------------------------------------------------------
// A scripted Supabase double. `responses[table]` is a QUEUE of responses, one
// per terminal call (.single()/.maybeSingle()/await) against that table — this
// lets one table (e.g. workspace_pages) serve several distinct calls in order.
// insert/update/delete payloads are recorded into `captured`. The chain also
// tracks the last select() arg so a queued response can key off it if needed,
// but tests here only rely on call ORDER.
// ---------------------------------------------------------------------------
function makeScriptedSupabase(
  responses: Record<string, Resp[]>,
  captured: Capture[],
) {
  function builder(table: string) {
    const queue = responses[table] ?? [];
    const next = (): Resp => (queue.length > 0 ? queue.shift()! : { data: null });
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "neq", "ilike", "order", "limit"]) {
      chain[m] = () => chain;
    }
    chain.insert = (payload: unknown) => {
      captured.push({ table, op: "insert", payload });
      return chain;
    };
    chain.update = (payload: unknown) => {
      captured.push({ table, op: "update", payload });
      return chain;
    };
    chain.delete = () => {
      captured.push({ table, op: "delete", payload: null });
      return chain;
    };
    chain.single = async () => next();
    chain.maybeSingle = async () => next();
    chain.then = (resolve: (v: Resp) => unknown) => resolve(next());
    return chain;
  }
  return { from: (t: string) => builder(t), rpc: vi.fn() };
}

// ===========================================================================
// FIX 1 — createPageFromTemplate child-content normalization
// ===========================================================================
describe("createPageFromTemplate child-content normalization", () => {
  it("inserts a child whose content is a JSON-string array as the PARSED array", async () => {
    const captured: Capture[] = [];
    const childContentString = JSON.stringify([{ type: "paragraph" }]);
    const template = {
      id: "tpl-1",
      name: "Spec",
      database_id: "db-1",
      icon: null,
      content: [{ type: "heading" }],
      default_properties: {},
      child_pages: [{ title: "Child A", content: childContentString }],
    };
    const responses: Record<string, Resp[]> = {
      // 1) template fetch  (single)
      workspace_templates: [{ data: template }],
      workspace_pages: [
        // 2) row page insert .select().single()
        { data: { id: "page-1", title: "Spec" } },
        // 3) content re-write UPDATE (awaited)
        { data: null },
        // 4) children insert .select("id") (awaited)
        { data: [{ id: "child-1" }] },
        // 5) per-child content UPDATE (awaited)
        { data: null },
      ],
      // database_rows mirror UPDATE (awaited) — content present → runs
      database_rows: [{ data: null }],
    };
    const supabase = makeScriptedSupabase(responses, captured);

    const res = await createPageFromTemplate(
      { template_id: "tpl-1" },
      ctx,
      supabase as never,
    );

    expect(res.error).toBeUndefined();

    // Find the child insert: a workspace_pages insert whose payload is an array
    // (the batched children insert) — distinct from the single-object row insert.
    const childInsert = captured.find(
      (c) =>
        c.table === "workspace_pages" &&
        c.op === "insert" &&
        Array.isArray(c.payload),
    );
    expect(childInsert).toBeDefined();
    const childRow = (childInsert!.payload as Array<{ content: unknown }>)[0];
    // Normalized: the JSON-string array became a real array of valid BlockNote
    // blocks (type preserved, id added), not the raw string.
    const content = childRow.content as Array<Record<string, unknown>>;
    expect(Array.isArray(content)).toBe(true);
    expect(typeof childRow.content).not.toBe("string");
    expect(content[0].type).toBe("paragraph");
    expect(typeof content[0].id).toBe("string");
  });

  it("returns an error referencing the child title and inserts NO children for unparseable content", async () => {
    const captured: Capture[] = [];
    const template = {
      id: "tpl-1",
      name: "Spec",
      database_id: "db-1",
      icon: null,
      content: [{ type: "heading" }],
      default_properties: {},
      child_pages: [{ title: "Broken Child", content: "oops" }],
    };
    const responses: Record<string, Resp[]> = {
      workspace_templates: [{ data: template }],
      workspace_pages: [
        // row page insert .select().single()
        { data: { id: "page-1", title: "Spec" } },
        // content re-write UPDATE (awaited)
        { data: null },
      ],
      database_rows: [{ data: null }],
    };
    const supabase = makeScriptedSupabase(responses, captured);

    const res = await createPageFromTemplate(
      { template_id: "tpl-1" },
      ctx,
      supabase as never,
    );

    expect(res.error).toBeDefined();
    expect(res.error).toContain("Broken Child");

    // No children inserted: no workspace_pages insert with an array payload.
    const childInsert = captured.find(
      (c) =>
        c.table === "workspace_pages" &&
        c.op === "insert" &&
        Array.isArray(c.payload),
    );
    expect(childInsert).toBeUndefined();
  });

  it("reports child_pages_created equal to the number of created child ids", async () => {
    const captured: Capture[] = [];
    const template = {
      id: "tpl-1",
      name: "Spec",
      database_id: "db-1",
      icon: null,
      content: [{ type: "heading" }],
      default_properties: {},
      child_pages: [
        { title: "A", content: [{ type: "paragraph" }] },
        { title: "B", content: [{ type: "paragraph" }] },
        { title: "C", content: [{ type: "paragraph" }] },
      ],
    };
    const responses: Record<string, Resp[]> = {
      workspace_templates: [{ data: template }],
      workspace_pages: [
        // row page insert .select().single()
        { data: { id: "page-1", title: "Spec" } },
        // content re-write UPDATE (awaited)
        { data: null },
        // children insert .select("id") — 3 rows
        { data: [{ id: "c1" }, { id: "c2" }, { id: "c3" }] },
        // 3 per-child content UPDATEs (awaited)
        { data: null },
        { data: null },
        { data: null },
      ],
      database_rows: [{ data: null }],
    };
    const supabase = makeScriptedSupabase(responses, captured);

    const res = await createPageFromTemplate(
      { template_id: "tpl-1" },
      ctx,
      supabase as never,
    );

    expect(res.error).toBeUndefined();
    expect((res.data as { child_pages_created: number }).child_pages_created).toBe(
      3,
    );
  });
});

// ===========================================================================
// FIX 2 — createTeamspace insert carries created_by === ctx.personId
// ===========================================================================
describe("createTeamspace created_by", () => {
  it("records created_by from ctx.personId in the insert payload", async () => {
    const captured: Capture[] = [];
    const responses: Record<string, Resp[]> = {
      workspace_teamspaces: [
        // max-position probe (awaited array)
        { data: [{ position: 2 }] },
        // insert().select().single()
        { data: { id: "ts-new", name: "Growth", position: 3 } },
      ],
    };
    const supabase = makeScriptedSupabase(responses, captured);

    const res = await createTeamspace(
      { name: "Growth" },
      ctx,
      supabase as never,
    );

    expect(res.error).toBeUndefined();
    const insert = captured.find(
      (c) => c.table === "workspace_teamspaces" && c.op === "insert",
    );
    expect(insert).toBeDefined();
    expect(insert!.payload).toMatchObject({ created_by: "person-1" });
  });
});

// ===========================================================================
// FIX 3 — archiveWorkspacePage update payload
// ===========================================================================
describe("archiveWorkspacePage update payload", () => {
  it("sets is_archived, archived_at (string), archived_by === ctx.personId", async () => {
    const captured: Capture[] = [];
    // org_owner short-circuits canMutatePageByAuthor → no extra queries needed.
    const responses: Record<string, Resp[]> = {
      workspace_pages: [
        // the update (awaited) → { error: undefined }
        { data: null },
      ],
    };
    const supabase = makeScriptedSupabase(responses, captured);

    const res = await archiveWorkspacePage(
      { id: "page-1" },
      ctx,
      supabase as never,
    );

    expect(res.error).toBeUndefined();
    const update = captured.find(
      (c) => c.table === "workspace_pages" && c.op === "update",
    );
    expect(update).toBeDefined();
    const payload = update!.payload as Record<string, unknown>;
    expect(payload.is_archived).toBe(true);
    expect(typeof payload.archived_at).toBe("string");
    expect(payload.archived_by).toBe("person-1");
  });
});

// ===========================================================================
// FIX 4 — deleteDatabaseProperty no longer touches database_values
// ===========================================================================
describe("deleteDatabaseProperty no database_values", () => {
  it("never queries database_values and still deletes from database_properties", async () => {
    const fromCalls: string[] = [];
    const captured: Capture[] = [];
    const responses: Record<string, Resp[]> = {
      // isPropertyInOrg: property lookup → has workspace_database_id
      database_properties: [
        { data: { workspace_database_id: "wsdb-1" } },
        // (the delete is awaited later) → no error
        { data: null },
      ],
      // isPropertyInOrg: workspace_databases org match
      workspace_databases: [{ data: { org_id: "org-1" } }],
    };
    const base = makeScriptedSupabase(responses, captured);
    const supabase = {
      from: (t: string) => {
        fromCalls.push(t);
        return base.from(t);
      },
      rpc: base.rpc,
    };

    const res = await deleteDatabaseProperty(
      { property_id: "prop-1" },
      ctx,
      supabase as never,
    );

    expect(res.error).toBeUndefined();
    // No call to the dropped legacy table.
    expect(fromCalls).not.toContain("database_values");
    expect(captured.some((c) => c.table === "database_values")).toBe(false);
    // The property delete still happens.
    const del = captured.find(
      (c) => c.table === "database_properties" && c.op === "delete",
    );
    expect(del).toBeDefined();
  });
});
