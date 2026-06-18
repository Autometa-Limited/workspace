import { describe, it, expect, vi, beforeEach } from "vitest";

// Same module stubs the sibling workspace tests use: migration flags have no
// Supabase URL in vitest, and Liveblocks room flushing has no server. The
// property/row handlers under test don't hit either, but importing ../workspace
// pulls the whole module in, so keep the stubs to be safe.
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
  broadcastWorkspaceChange: vi.fn().mockResolvedValue(undefined),
}));

import {
  createDatabaseProperty,
  createDatabaseRow,
  createDatabaseView,
  createTemplate,
} from "../workspace";
import type { UserContext } from "../types";

// ---------------------------------------------------------------------------
// Sequenced fake Supabase (same shape as workspace-move-rows.test.ts).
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
    for (const m of ["select", "eq", "is", "neq", "ilike", "order", "limit"]) {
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

const ctx: UserContext = {
  personId: "person-1",
  orgId: "org-1",
  role: "org_owner",
  teamIds: ["team-1"],
};

// createDatabaseProperty's query order, for reference:
//   1. isDatabaseInOrg  -> workspace_pages.select(org_id).eq(id).maybeSingle()
//   2. workspace_databases.select(id).eq(page_id).maybeSingle()  (mirror lookup)
//   3. database_properties position probe -> .order().limit() (awaited array)
//   4. database_properties.insert().select().single()
// Validation (type + options) happens BETWEEN step 1 and step 2, so an options
// failure short-circuits before the mirror lookup.
function propSupabase(opts: {
  // workspace_pages org for the isDatabaseInOrg gate; default in-org.
  pageOrg?: string | null;
  // workspace_databases mirror row; default present.
  mirror?: Resp;
  // position probe rows; default empty.
  probe?: unknown[];
  // insert result.
  inserted?: Resp;
  captured?: Captured[];
}) {
  return makeSeqSupabase(
    {
      workspace_pages: [
        {
          data:
            opts.pageOrg === null
              ? null
              : { org_id: opts.pageOrg ?? "org-1" },
        },
      ],
      workspace_databases: [opts.mirror ?? { data: { id: "wsdb-1" } }],
      database_properties: [
        { data: opts.probe ?? [] },
        opts.inserted ?? { data: { id: "prop-new" } },
      ],
    },
    { captured: opts.captured },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

// ===========================================================================
// 1. relation property without options.related_database_id
// ===========================================================================
describe("create_database_property — relation validation", () => {
  it("rejects a relation property with no options.related_database_id and writes nothing", async () => {
    const captured: Captured[] = [];
    const supabase = propSupabase({ captured });
    const res = await createDatabaseProperty(
      { database_id: "db-1", name: "Linked", type: "relation" },
      ctx,
      supabase as never,
    );
    expect(res.data).toBeUndefined();
    expect(res.error).toBe(
      "relation property requires options.related_database_id (workspace_pages.id of the target database)",
    );
    expect(captured.find((c) => c.op === "insert")).toBeUndefined();
  });

  it("rejects a relation property whose options omit related_database_id", async () => {
    const captured: Captured[] = [];
    const supabase = propSupabase({ captured });
    const res = await createDatabaseProperty(
      {
        database_id: "db-1",
        name: "Linked",
        type: "relation",
        options: { single: true },
      },
      ctx,
      supabase as never,
    );
    expect(res.error).toMatch(/related_database_id/);
    expect(captured.find((c) => c.op === "insert")).toBeUndefined();
  });
});

// ===========================================================================
// 2. select / status with NO options
//    FINDING: validatePropertyOptions returns null for these types, so the
//    property is created with options=null. Documents current (intentional)
//    behaviour — option-less select/status is allowed at create time.
// ===========================================================================
describe("create_database_property — select/status with no options", () => {
  it("creates a select property with no options (options stored as null)", async () => {
    const captured: Captured[] = [];
    const supabase = propSupabase({
      inserted: { data: { id: "prop-sel", type: "select", options: null } },
      captured,
    });
    const res = await createDatabaseProperty(
      { database_id: "db-1", name: "Stage", type: "select" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    const insert = captured.find((c) => c.op === "insert");
    expect(insert?.table).toBe("database_properties");
    // No validation error -> insert proceeds with options coerced to null.
    expect((insert?.payload as Record<string, unknown>).type).toBe("select");
    expect((insert?.payload as Record<string, unknown>).options).toBeNull();
  });

  it("creates a status property with no options (options stored as null)", async () => {
    const captured: Captured[] = [];
    const supabase = propSupabase({
      inserted: { data: { id: "prop-st", type: "status", options: null } },
      captured,
    });
    const res = await createDatabaseProperty(
      { database_id: "db-1", name: "State", type: "status" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    const insert = captured.find((c) => c.op === "insert");
    expect((insert?.payload as Record<string, unknown>).options).toBeNull();
  });
});

// ===========================================================================
// 3. rollup missing required options
// ===========================================================================
describe("create_database_property — rollup validation", () => {
  it("rejects a rollup with no options at all (first missing key reported)", async () => {
    const captured: Captured[] = [];
    const supabase = propSupabase({ captured });
    const res = await createDatabaseProperty(
      { database_id: "db-1", name: "Sum", type: "rollup" },
      ctx,
      supabase as never,
    );
    expect(res.data).toBeUndefined();
    // required order is relation_property_id, target_property_id, aggregation
    expect(res.error).toBe(
      "rollup property requires options.relation_property_id (missing). See src/lib/utils/rollup.ts for valid aggregation values.",
    );
    expect(captured.find((c) => c.op === "insert")).toBeUndefined();
  });

  it("rejects a rollup missing only aggregation", async () => {
    const captured: Captured[] = [];
    const supabase = propSupabase({ captured });
    const res = await createDatabaseProperty(
      {
        database_id: "db-1",
        name: "Sum",
        type: "rollup",
        options: {
          relation_property_id: "rel-1",
          target_property_id: "tgt-1",
        },
      },
      ctx,
      supabase as never,
    );
    expect(res.error).toBe(
      "rollup property requires options.aggregation (missing). See src/lib/utils/rollup.ts for valid aggregation values.",
    );
    expect(captured.find((c) => c.op === "insert")).toBeUndefined();
  });

  it("accepts a fully-specified rollup", async () => {
    const captured: Captured[] = [];
    const supabase = propSupabase({
      inserted: { data: { id: "prop-roll", type: "rollup" } },
      captured,
    });
    const res = await createDatabaseProperty(
      {
        database_id: "db-1",
        name: "Sum",
        type: "rollup",
        options: {
          relation_property_id: "rel-1",
          target_property_id: "tgt-1",
          aggregation: "sum",
        },
      },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(captured.find((c) => c.op === "insert")?.table).toBe(
      "database_properties",
    );
  });
});

// ===========================================================================
// 4. happy path — select with options
// ===========================================================================
describe("create_database_property — happy path", () => {
  it("inserts a select property with options + computed position and returns the row", async () => {
    const captured: Captured[] = [];
    const created = {
      id: "prop-sel",
      name: "Priority",
      type: "select",
      position: 3,
    };
    const supabase = propSupabase({
      probe: [{ position: 2 }], // highest existing position 2 -> next is 3
      inserted: { data: created },
      captured,
    });
    const options = {
      options: [
        { id: "o1", label: "High" },
        { id: "o2", label: "Low" },
      ],
    };
    const res = await createDatabaseProperty(
      { database_id: "db-1", name: "Priority", type: "select", options },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(res.data).toEqual(created);

    const insert = captured.find((c) => c.op === "insert");
    expect(insert?.table).toBe("database_properties");
    expect(insert?.payload).toMatchObject({
      database_id: "db-1",
      workspace_database_id: "wsdb-1",
      name: "Priority",
      type: "select",
      options,
      position: 3,
    });
  });
});

// ===========================================================================
// 5. missing args / cross-org gates
// ===========================================================================
describe("create_database_property — arg + org gates", () => {
  it("rejects missing database_id / name / type before any query", async () => {
    const captured: Captured[] = [];
    const supabase = propSupabase({ captured });
    const res = await createDatabaseProperty(
      { name: "X", type: "text" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBe("Missing database_id, name, or type");
    expect(captured.length).toBe(0);
  });

  it("rejects a database that belongs to another org with ORG_GATE_ERROR", async () => {
    const captured: Captured[] = [];
    const supabase = propSupabase({ pageOrg: "org-2", captured });
    const res = await createDatabaseProperty(
      { database_id: "db-1", name: "X", type: "text" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBe("Database not found or not accessible");
    expect(captured.find((c) => c.op === "insert")).toBeUndefined();
  });

  it("rejects an unknown type string and lists the allowed types", async () => {
    const captured: Captured[] = [];
    const supabase = propSupabase({ captured });
    const res = await createDatabaseProperty(
      { database_id: "db-1", name: "X", type: "rating" },
      ctx,
      supabase as never,
    );
    expect(res.error).toMatch(/^Invalid property type 'rating'\. Allowed: /);
    expect(captured.find((c) => c.op === "insert")).toBeUndefined();
  });

  it("errors when the workspace_databases mirror is missing", async () => {
    const captured: Captured[] = [];
    const supabase = propSupabase({ mirror: { data: null }, captured });
    const res = await createDatabaseProperty(
      { database_id: "db-1", name: "X", type: "text" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBe(
      "workspace_databases mirror not found — is database_id correct?",
    );
    expect(captured.find((c) => c.op === "insert")).toBeUndefined();
  });
});

// ===========================================================================
// 6. malformed schema that DOES persist — documents gaps
//    FINDING: createDatabaseProperty never checks for a duplicate property
//    name within the same database, so two properties named "Stage" both
//    insert successfully. (DB has no unique constraint on (database_id, name)
//    that this handler relies on — see FINDINGS.)
// ===========================================================================
describe("create_database_property — duplicate name (no dedup)", () => {
  it("creates a second property with a name that already exists (no uniqueness check)", async () => {
    const captured: Captured[] = [];
    // probe returns an existing property at position 0; handler does NOT read
    // its name, so a same-named insert sails through.
    const supabase = propSupabase({
      probe: [{ position: 0 }],
      inserted: { data: { id: "prop-dup", name: "Stage", type: "text" } },
      captured,
    });
    const res = await createDatabaseProperty(
      { database_id: "db-1", name: "Stage", type: "text" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    const insert = captured.find((c) => c.op === "insert");
    expect((insert?.payload as Record<string, unknown>).name).toBe("Stage");
    expect((insert?.payload as Record<string, unknown>).position).toBe(1);
  });
});

// ===========================================================================
// create_database_row arg validation + cross-org parent gate
// ===========================================================================
describe("create_database_row — arg + org gates", () => {
  it("rejects a missing database_id before any query", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase({}, { captured });
    const res = await createDatabaseRow(
      { title: "Row" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBe("Missing database_id or title");
    expect(captured.length).toBe(0);
  });

  it("rejects a missing title before any query", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase({}, { captured });
    const res = await createDatabaseRow(
      { database_id: "db-1" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBe("Missing database_id or title");
    expect(captured.length).toBe(0);
  });

  it("rejects a parent database in another org with ORG_GATE_ERROR and writes nothing", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      {
        workspace_pages: [
          // parent lookup -> different org
          { data: { teamspace_id: "ts-x", org_id: "org-2" } },
        ],
      },
      { captured },
    );
    const res = await createDatabaseRow(
      { database_id: "db-1", title: "Row" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBe("Database not found or not accessible");
    expect(captured.find((c) => c.op === "insert")).toBeUndefined();
  });

  it("rejects when the parent database page does not exist (parent null)", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      { workspace_pages: [{ data: null }] },
      { captured },
    );
    const res = await createDatabaseRow(
      { database_id: "db-missing", title: "Row" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBe("Database not found or not accessible");
    expect(captured.find((c) => c.op === "insert")).toBeUndefined();
  });
});

// ===========================================================================
// Double-encoded options (the Atlas board "No Value 100" bug).
//
// LLM callers frequently pass `options` as a JSON-encoded STRING rather than
// an object. Stored verbatim into the JSONB column it becomes a JSON string,
// so parsePropertyOptions (board/table views) reads `opts.options` off a
// string, gets undefined, and renders the property as if it had no options —
// every row on a board grouped by it collapses into "No Value".
//
// coerceOptionsObject must parse the string back into an object at the write
// door so what lands in the column is always an object (or null).
// ===========================================================================
describe("create_database_property — options coercion", () => {
  it("parses a JSON-string options payload into an object before insert", async () => {
    const captured: Captured[] = [];
    const supabase = propSupabase({
      inserted: { data: { id: "prop-type", type: "select" } },
      captured,
    });
    const res = await createDatabaseProperty(
      {
        database_id: "db-1",
        name: "Type",
        type: "select",
        // The bug input: options as a stringified JSON blob.
        options:
          '{"options":[{"label":"Bug","color":"red"},{"label":"Feature","color":"blue"}]}',
      },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    const insert = captured.find((c) => c.op === "insert");
    const stored = (insert?.payload as Record<string, unknown>).options;
    // Must be a real object, NOT a string.
    expect(typeof stored).toBe("object");
    expect(Array.isArray(stored)).toBe(false);
    expect(
      ((stored as Record<string, unknown>).options as unknown[]).length,
    ).toBe(2);
  });

  it("passes a real object options payload through untouched", async () => {
    const captured: Captured[] = [];
    const supabase = propSupabase({
      inserted: { data: { id: "prop-pri", type: "select" } },
      captured,
    });
    const optionsObj = {
      options: [{ label: "P0", color: "red" }],
    };
    const res = await createDatabaseProperty(
      { database_id: "db-1", name: "Priority", type: "select", options: optionsObj },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    const insert = captured.find((c) => c.op === "insert");
    expect((insert?.payload as Record<string, unknown>).options).toEqual(
      optionsObj,
    );
  });

  it("stores null when options is an unparseable string", async () => {
    const captured: Captured[] = [];
    const supabase = propSupabase({
      inserted: { data: { id: "prop-x", type: "select" } },
      captured,
    });
    const res = await createDatabaseProperty(
      { database_id: "db-1", name: "Broken", type: "select", options: "not json{" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    const insert = captured.find((c) => c.op === "insert");
    expect((insert?.payload as Record<string, unknown>).options).toBeNull();
  });
});

// ===========================================================================
// create_database_view — config coercion (same JSON-string trap as options).
// A board/table view whose config (groupBy/sort/filters) is stored as a string
// silently loses its grouping. Query order:
//   1. isDatabaseInOrg -> workspace_pages.maybeSingle()
//   2. workspace_databases mirror lookup -> maybeSingle()
//   3. database_views position probe (awaited array)
//   4. database_views.insert().select().single()
// ===========================================================================
describe("create_database_view — config coercion", () => {
  function viewSupabase(captured: Captured[]) {
    return makeSeqSupabase(
      {
        workspace_pages: [{ data: { org_id: "org-1" } }],
        workspace_databases: [{ data: { id: "wsdb-1" } }],
        database_views: [{ data: [] }, { data: { id: "view-new" } }],
      },
      { captured },
    );
  }

  it("parses a JSON-string config into an object before insert", async () => {
    const captured: Captured[] = [];
    const res = await createDatabaseView(
      {
        database_id: "db-1",
        name: "Board",
        type: "board",
        config: '{"groupBy":"Type"}',
      },
      ctx,
      viewSupabase(captured) as never,
    );
    expect(res.error).toBeUndefined();
    const insert = captured.find((c) => c.op === "insert");
    const cfg = (insert?.payload as Record<string, unknown>).config;
    expect(typeof cfg).toBe("object");
    expect((cfg as Record<string, unknown>).groupBy).toBe("Type");
  });

  it("defaults to {} when config is an unparseable string", async () => {
    const captured: Captured[] = [];
    const res = await createDatabaseView(
      { database_id: "db-1", name: "Table", type: "table", config: "oops{" },
      ctx,
      viewSupabase(captured) as never,
    );
    expect(res.error).toBeUndefined();
    const insert = captured.find((c) => c.op === "insert");
    expect((insert?.payload as Record<string, unknown>).config).toEqual({});
  });
});

// ===========================================================================
// create_template — default_properties (object) + child_pages (array) coercion.
// createTemplate inserts straight into workspace_templates.
// ===========================================================================
describe("create_template — JSONB field coercion", () => {
  it("parses JSON-string default_properties and child_pages before insert", async () => {
    const captured: Captured[] = [];
    const supabase = makeSeqSupabase(
      { workspace_templates: [{ data: { id: "tpl-new" } }] },
      { captured },
    );
    const res = await createTemplate(
      {
        database_id: "db-1",
        name: "Bug",
        default_properties: '{"Status":"Backlog"}',
        child_pages: '[{"title":"Repro steps"}]',
      },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    const insert = captured.find((c) => c.op === "insert");
    const payload = insert?.payload as Record<string, unknown>;
    expect(typeof payload.default_properties).toBe("object");
    expect(Array.isArray(payload.default_properties)).toBe(false);
    expect(
      (payload.default_properties as Record<string, unknown>).Status,
    ).toBe("Backlog");
    expect(Array.isArray(payload.child_pages)).toBe(true);
    expect((payload.child_pages as unknown[]).length).toBe(1);
  });
});
