import { describe, it, expect, vi, beforeEach } from "vitest";

// Same module stubs as the sibling workspace tests: migration flags have no
// Supabase URL in vitest, Liveblocks room flushing has no server, and the
// realtime broadcast fires a fetch we don't want to hit. Importing ../workspace
// transitively pulls all three in, so stub them to safe no-ops.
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

vi.mock("@/lib/realtime/broadcast", () => ({
  broadcastPageUpdate: vi.fn().mockResolvedValue(undefined),
  pageUpdatesTopic: (id: string) => `page-updates:${id}`,
}));

import {
  createWorkspacePage,
  updateWorkspacePage,
  moveWorkspacePage,
  archiveWorkspacePage,
  deleteWorkspacePage,
  normalizeBlockContent,
} from "../workspace";
import type { UserContext, ToolResult } from "../types";

// ---------------------------------------------------------------------------
// Sequenced fake Supabase (copied from workspace-move-rows.test.ts).
//
// Each table gets a QUEUE of responses consumed in call order by whichever
// terminal the chain hits (single / maybeSingle / await). insert/update/delete
// payloads are recorded into `captured`.
// ---------------------------------------------------------------------------
type Resp = { data: unknown; error?: unknown; count?: number };
type Captured = { table: string; op: string; payload: unknown };

function makeSeqSupabase(
  byTable: Record<string, Resp[]>,
  opts?: { captured?: Captured[]; rpc?: ReturnType<typeof vi.fn> },
) {
  const captured = opts?.captured;
  const queues: Record<string, Resp[]> = {};
  for (const [t, rs] of Object.entries(byTable)) queues[t] = [...rs];

  function nextResp(table: string): Resp {
    const q = queues[table];
    if (q && q.length) return q.shift() as Resp;
    return { data: null };
  }

  function builder(table: string) {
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
    chain.single = async () => nextResp(table);
    chain.maybeSingle = async () => nextResp(table);
    chain.then = (resolve: (v: Resp) => unknown) => resolve(nextResp(table));
    return chain;
  }

  return {
    from: (t: string) => builder(t),
    rpc: opts?.rpc ?? vi.fn().mockResolvedValue({ data: null, error: null }),
  };
}

// org_owner so the author/ACL gates pass.
const ctx: UserContext = {
  personId: "person-1",
  orgId: "org-1",
  role: "org_owner",
  teamIds: ["team-1"],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

// ===========================================================================
// update_workspace_page — content normalisation edge cases
// ===========================================================================
describe("normalizeBlockContent — heading alias canonicalisation", () => {
  type Blk = { type: string; props?: Record<string, unknown> };
  const norm = (blocks: unknown[]) => {
    const r = normalizeBlockContent(blocks);
    if ("error" in r) throw new Error(r.error);
    return r.blocks as Blk[];
  };

  it("maps heading1 / heading2 / heading3 → heading with the right level", () => {
    const out = norm([
      { type: "heading1", content: "A" },
      { type: "heading2", content: "B" },
      { type: "heading3", content: "C" },
    ]);
    expect(out.map((b) => b.type)).toEqual(["heading", "heading", "heading"]);
    expect(out.map((b) => b.props?.level)).toEqual([1, 2, 3]);
  });

  it("maps short/spaced aliases (h2, 'header 3', heading_1) too", () => {
    const out = norm([
      { type: "h2", content: "x" },
      { type: "header 3", content: "y" },
      { type: "heading_1", content: "z" },
    ]);
    expect(out.map((b) => b.type)).toEqual(["heading", "heading", "heading"]);
    expect(out.map((b) => b.props?.level)).toEqual([2, 3, 1]);
  });

  it("preserves a canonical heading (type 'heading' + level) unchanged", () => {
    const out = norm([{ type: "heading", props: { level: 2 }, content: "h" }]);
    expect(out[0].type).toBe("heading");
    expect(out[0].props?.level).toBe(2);
  });

  it("does NOT touch unrelated types (paragraph, bulletListItem)", () => {
    const out = norm([
      { type: "paragraph", content: "p" },
      { type: "bulletListItem", content: "b" },
    ]);
    expect(out.map((b) => b.type)).toEqual(["paragraph", "bulletListItem"]);
  });

  it("canonicalises common non-heading aliases (list/todo/code/quote)", () => {
    const out = norm([
      { type: "bulletList", content: "1" },
      { type: "numbered_list", content: "2" },
      { type: "todo", content: "3" },
      { type: "checkbox", content: "4" },
      { type: "code", content: "5" },
      { type: "blockquote", content: "6" },
      { type: "img", props: { url: "u" } },
    ]);
    expect(out.map((b) => b.type)).toEqual([
      "bulletListItem",
      "numberedListItem",
      "checkListItem",
      "checkListItem",
      "codeBlock",
      "quote",
      "image",
    ]);
  });

  it("leaves canonical + custom block types (databaseEmbed) untouched", () => {
    const out = norm([
      { type: "numberedListItem", content: "n" },
      { type: "codeBlock", content: "c" },
      { type: "databaseEmbed", props: { databaseId: "db1" } },
    ]);
    expect(out.map((b) => b.type)).toEqual([
      "numberedListItem",
      "codeBlock",
      "databaseEmbed",
    ]);
  });

  it("degrades any UNKNOWN type to a paragraph (whitelist guard) — text preserved", () => {
    const out = norm([
      { type: "section", content: "kept text" },
      { type: "callout", content: [{ type: "text", text: "c", styles: {} }] }, // custom → stays
      { type: "totally_made_up", content: "x" },
    ]);
    expect(out[0].type).toBe("paragraph");
    // text survives the degrade (so the page never silently loses the words)
    expect(
      ((out[0] as Record<string, unknown>).content as { text: string }[])[0]
        .text,
    ).toBe("kept text");
    expect(out[1].type).toBe("callout"); // known custom block — not degraded
    expect(out[2].type).toBe("paragraph");
  });
});

describe("updateWorkspacePage — content normalisation", () => {
  it("(1) parses a JSON STRING of an array and stores it as an array", async () => {
    const captured: Captured[] = [];
    const blocks = [
      { type: "heading", content: "Title" },
      { type: "paragraph", content: "body" },
    ];
    const supabase = makeSeqSupabase(
      { workspace_pages: [{ data: { id: "p1", title: "X" } }] },
      { captured },
    );

    const res: ToolResult = await updateWorkspacePage(
      { id: "p1", content: JSON.stringify(blocks) },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();

    const update = captured.find((c) => c.op === "update");
    expect(update?.table).toBe("workspace_pages");
    // Stored as a real array of NORMALIZED blocks (not the raw string): the
    // types/order are preserved and every block gets a BlockNote id.
    const stored = (update?.payload as Record<string, unknown>)
      .content as Array<Record<string, unknown>>;
    expect(Array.isArray(stored)).toBe(true);
    expect(stored.map((b) => b.type)).toEqual(["heading", "paragraph"]);
    expect(stored.every((b) => typeof b.id === "string")).toBe(true);
    expect(typeof (update?.payload as Record<string, unknown>).content).not.toBe(
      "string",
    );
  });

  it("(2) rejects a plain non-JSON string and does NOT write", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      { workspace_pages: [{ data: { id: "p1" } }] },
      { captured },
    );

    const res = await updateWorkspacePage(
      { id: "p1", content: "hello world" },
      ctx,
      supabase as never,
    );
    expect(res.data).toBeUndefined();
    expect(res.error).toMatch(/unparseable/i);
    // No update was issued — the page is not silently wiped.
    expect(captured.find((c) => c.op === "update")).toBeUndefined();
  });

  it("(3) allows content: [] (clears content) without erroring", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      { workspace_pages: [{ data: { id: "p1", title: "X" } }] },
      { captured },
    );

    const res = await updateWorkspacePage(
      { id: "p1", content: [] },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();

    const update = captured.find((c) => c.op === "update");
    expect((update?.payload as Record<string, unknown>).content).toEqual([]);
  });

  it("(3b) bumps content_external_rev on a content write (editor reseed stamp)", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      { workspace_pages: [{ data: { id: "p1", title: "X" } }] },
      { captured },
    );
    const before = Date.now();

    const res = await updateWorkspacePage(
      { id: "p1", content: [{ type: "paragraph", content: "hi" }] },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();

    // A second update carries the monotonic rev — this is what makes the editor
    // reseed past a stale/cached Yjs room on the next mount.
    const revUpdate = captured.find(
      (c) =>
        c.op === "update" &&
        "content_external_rev" in (c.payload as Record<string, unknown>),
    );
    expect(revUpdate).toBeTruthy();
    const rev = (revUpdate!.payload as Record<string, number>)
      .content_external_rev;
    expect(typeof rev).toBe("number");
    expect(rev).toBeGreaterThanOrEqual(before);
  });

  it("(3c) does NOT bump content_external_rev for a title-only update", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      { workspace_pages: [{ data: { id: "p1", title: "New" } }] },
      { captured },
    );

    await updateWorkspacePage({ id: "p1", title: "New" }, ctx, supabase as never);

    const revUpdate = captured.find(
      (c) =>
        c.op === "update" &&
        "content_external_rev" in (c.payload as Record<string, unknown>),
    );
    expect(revUpdate).toBeUndefined();
  });

  it("(4) returns 'No fields to update' when only id is provided", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase({}, { captured });

    const res = await updateWorkspacePage({ id: "p1" }, ctx, supabase as never);
    expect(res.error).toMatch(/no fields to update/i);
    expect(captured.find((c) => c.op === "update")).toBeUndefined();
  });

  it("returns 'Missing id' when id is absent", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase({}, { captured });

    const res = await updateWorkspacePage(
      { content: [] },
      ctx,
      supabase as never,
    );
    expect(res.error).toMatch(/missing id/i);
    expect(captured.length).toBe(0);
  });

  it("(5) DEGRADES an unknown block type to a paragraph (text preserved, never crashes the editor)", async () => {
    const captured: Captured[] = [];
    const garbage = [{ type: "totally-fake", content: "x" }];
    const supabase = makeSeqSupabase(
      { workspace_pages: [{ data: { id: "p1", title: "X" } }] },
      { captured },
    );

    const res = await updateWorkspacePage(
      { id: "p1", content: garbage },
      ctx,
      supabase as never,
    );
    // An unrecognised type is no longer stored verbatim (which made BlockNote
    // throw "Error creating document from blocks" and blank the page) — the
    // whitelist guard degrades it to a paragraph, keeping the inline text and a
    // valid BlockNote shape (id + props + children).
    expect(res.error).toBeUndefined();
    const update = captured.find((c) => c.op === "update");
    const stored = (update?.payload as Record<string, unknown>)
      .content as Array<Record<string, unknown>>;
    expect(stored[0].type).toBe("paragraph");
    expect(typeof stored[0].id).toBe("string");
    expect(stored[0].props).toBeDefined();
    expect(stored[0].children).toEqual([]);
    expect(stored[0].content).toEqual([{ type: "text", text: "x", styles: {} }]);
  });
});

// ===========================================================================
// create_workspace_page
// ===========================================================================
describe("createWorkspacePage", () => {
  it("(6a) rejects a missing title without writing", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase({}, { captured });

    const res = await createWorkspacePage({}, ctx, supabase as never);
    expect(res.error).toMatch(/missing title/i);
    expect(captured.find((c) => c.op === "insert")).toBeUndefined();
  });

  it("(6b) with page_type 'database' inserts the page + default Title property + Table view", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      {
        // position probe (awaited array), then insert().select().single()
        workspace_pages: [
          { data: [{ position: 2 }] },
          { data: { id: "db-1", title: "Specs", page_type: "database" } },
        ],
        // workspace_database mirror lookup → resolves workspace_database_id
        workspace_databases: [{ data: { id: "wsdb-1" } }],
      },
      { captured },
    );

    const res = await createWorkspacePage(
      { title: "Specs", page_type: "database" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect((res.data as { id: string }).id).toBe("db-1");

    const pageInsert = captured.find(
      (c) => c.op === "insert" && c.table === "workspace_pages",
    );
    expect(pageInsert?.payload).toMatchObject({
      org_id: "org-1",
      title: "Specs",
      page_type: "database",
      position: 3,
      content: [],
    });

    const propInsert = captured.find(
      (c) => c.op === "insert" && c.table === "database_properties",
    );
    expect(propInsert?.payload).toMatchObject({
      database_id: "db-1",
      workspace_database_id: "wsdb-1",
      name: "Title",
      type: "title",
    });

    const viewInsert = captured.find(
      (c) => c.op === "insert" && c.table === "database_views",
    );
    expect(viewInsert?.payload).toMatchObject({
      database_id: "db-1",
      workspace_database_id: "wsdb-1",
      name: "Table",
      type: "table",
    });
  });

  it("a plain 'page' type does NOT create a property/view", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      {
        workspace_pages: [
          { data: [{ position: -1 }] },
          { data: { id: "pg-1", title: "Notes", page_type: "page" } },
        ],
      },
      { captured },
    );

    const res = await createWorkspacePage(
      { title: "Notes" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(
      captured.find((c) => c.table === "database_properties"),
    ).toBeUndefined();
    expect(captured.find((c) => c.table === "database_views")).toBeUndefined();
  });
});

// ===========================================================================
// move / archive / delete — missing id guards
// ===========================================================================
describe("page lifecycle tools — missing id guards", () => {
  it("(7a) move_workspace_page without id errors and does not query", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase({}, { captured });
    const res = await moveWorkspacePage(
      { new_parent_id: "parent-2" },
      ctx,
      supabase as never,
    );
    expect(res.error).toMatch(/missing id/i);
    expect(captured.length).toBe(0);
  });

  it("(7b) archive_workspace_page without id errors and does not write", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase({}, { captured });
    const res = await archiveWorkspacePage({}, ctx, supabase as never);
    expect(res.error).toMatch(/missing id/i);
    expect(captured.find((c) => c.op === "update")).toBeUndefined();
  });

  it("(7c) delete_workspace_page without id errors and does not write", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase({}, { captured });
    const res = await deleteWorkspacePage({}, ctx, supabase as never);
    expect(res.error).toMatch(/missing id/i);
    expect(captured.find((c) => c.op === "delete")).toBeUndefined();
  });

  it("archive_workspace_page (org_owner) sets is_archived + archived_by", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      { workspace_pages: [{ data: null, error: null }] },
      { captured },
    );
    const res = await archiveWorkspacePage(
      { id: "p1" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(res.data).toMatchObject({ archived: true });
    const update = captured.find((c) => c.op === "update");
    expect(update?.payload).toMatchObject({
      is_archived: true,
      archived_by: "person-1",
    });
  });

  it("delete_workspace_page (org_owner) issues a delete scoped to id + org", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      { workspace_pages: [{ data: null, error: null }] },
      { captured },
    );
    const res = await deleteWorkspacePage(
      { id: "p1" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(res.data).toMatchObject({ deleted: true });
    expect(captured.find((c) => c.op === "delete")?.table).toBe(
      "workspace_pages",
    );
  });
});
