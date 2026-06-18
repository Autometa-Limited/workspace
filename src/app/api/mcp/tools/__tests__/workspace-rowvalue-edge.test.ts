import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Module stubs — identical to the sibling workspace tests. Importing
// ../workspace pulls in migration-flags + liveblocks-rooms + realtime
// broadcast, none of which have a backing service under vitest.
// ---------------------------------------------------------------------------
vi.mock("@/lib/realtime/broadcast", () => ({
  broadcastPageUpdate: vi.fn().mockResolvedValue(undefined),
  pageUpdatesTopic: (id: string) => "page-updates:" + id,
}));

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
  createDatabaseRow,
  updateRowValue,
  createPageFromTemplate,
} from "../workspace";
import type { UserContext } from "../types";

// ---------------------------------------------------------------------------
// Sequenced fake Supabase (same shape as workspace-move-rows.test.ts).
//
// Each table gets a QUEUE of responses, consumed in call order by whichever
// terminal the chain hits (.single / .maybeSingle / awaiting the builder).
// insert/update/delete payloads are recorded into `captured`.
// rpc is a vi.fn the caller programmes per test — here we use it to CAPTURE
// the p_value that normalizeRowValueForWrite actually wrote.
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

const ctx: UserContext = {
  personId: "person-1",
  orgId: "org-1",
  role: "org_owner",
  teamIds: ["team-1"],
};

// A status property with two options. id != label, and labels are
// TitleCase so we can probe case-insensitive resolution.
const STATUS_OPTIONS = [
  { id: "status-backlog", label: "Backlog" },
  { id: "status-done", label: "Done" },
];

const statusProp = (): Resp => ({
  data: { type: "status", options: { options: STATUS_OPTIONS } },
});

const multiSelectProp = (): Resp => ({
  data: {
    type: "multi_select",
    options: {
      options: [
        { id: "tag-red", label: "Red" },
        { id: "tag-green", label: "Green" },
        { id: "tag-blue", label: "Blue" },
      ],
    },
  },
});

const textProp = (): Resp => ({
  data: { type: "text", options: null },
});

const numberProp = (): Resp => ({
  data: { type: "number", options: null },
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

// Helper: run updateRowValue against a status/whatever property and return the
// p_value captured by the patch_database_row_property rpc.
async function runUpdateRowValue(propResp: Resp, value: unknown) {
  const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
  const supabase = makeSeqSupabase(
    {
      // isRowInOrg lookup → org matches
      database_rows: [{ data: { org_id: "org-1" } }, { data: null, error: null }],
      // normalizeRowValueForWrite property lookup
      database_properties: [propResp],
      // broadcastRowAndParent parent_id lookup
      workspace_pages: [{ data: { parent_id: null } }],
    },
    { rpc },
  );

  const res = await updateRowValue(
    { row_id: "row-1", property_id: "prop-1", value },
    ctx,
    supabase as never,
  );
  return { res, rpc };
}

// ===========================================================================
// updateRowValue — select/status canonicalisation
// ===========================================================================
describe("updateRowValue — status/select value canonicalisation", () => {
  it("1. resolves an option id to its label (status-backlog → Backlog)", async () => {
    const { res, rpc } = await runUpdateRowValue(statusProp(), "status-backlog");
    expect(res.error).toBeUndefined();
    expect(rpc).toHaveBeenCalledWith("patch_database_row_property", {
      p_row_id: "row-1",
      p_property_id: "prop-1",
      p_value: "Backlog",
    });
  });

  it("2. leaves an exact label untouched (Backlog → Backlog)", async () => {
    const { rpc } = await runUpdateRowValue(statusProp(), "Backlog");
    expect(rpc.mock.calls[0][1].p_value).toBe("Backlog");
  });

  it("3. canonicalises a case variant (backlog → Backlog)", async () => {
    const { rpc } = await runUpdateRowValue(statusProp(), "backlog");
    expect(rpc.mock.calls[0][1].p_value).toBe("Backlog");
  });

  it("4. passes an unknown value through unchanged (Frozen → Frozen)", async () => {
    const { rpc } = await runUpdateRowValue(statusProp(), "Frozen");
    expect(rpc.mock.calls[0][1].p_value).toBe("Frozen");
  });
});

// ===========================================================================
// updateRowValue — non-option property types are returned unchanged
// ===========================================================================
describe("updateRowValue — non-option property types pass through", () => {
  it("5a. text property value is written verbatim", async () => {
    const { rpc } = await runUpdateRowValue(textProp(), "Backlog");
    // Even though "Backlog" matches a status label, a text prop has no options
    // → returned as-is (and here the prop type is text, never looked up).
    expect(rpc.mock.calls[0][1].p_value).toBe("Backlog");
  });

  it("5b. number property value is written verbatim", async () => {
    const { rpc } = await runUpdateRowValue(numberProp(), 42);
    expect(rpc.mock.calls[0][1].p_value).toBe(42);
  });
});

// ===========================================================================
// updateRowValue — multi_select
// ===========================================================================
describe("updateRowValue — multi_select coercion", () => {
  it("6a. an array of ids/labels/case-variants → array of canonical labels", async () => {
    const { rpc } = await runUpdateRowValue(multiSelectProp(), [
      "tag-red", // id
      "Green", // exact label
      "blue", // case variant
    ]);
    expect(rpc.mock.calls[0][1].p_value).toEqual(["Red", "Green", "Blue"]);
  });

  it("6b. a single (non-array) value is wrapped into a one-element label array", async () => {
    const { rpc } = await runUpdateRowValue(multiSelectProp(), "tag-red");
    expect(rpc.mock.calls[0][1].p_value).toEqual(["Red"]);
  });

  it("6c. a comma-separated string is split into canonical labels", async () => {
    // An LLM passing "Red, Green" for a multi_select used to become ONE bogus
    // tag "Red, Green"; it is now split on commas and each part canonicalised.
    const { rpc } = await runUpdateRowValue(multiSelectProp(), "Red, Green");
    expect(rpc.mock.calls[0][1].p_value).toEqual(["Red", "Green"]);
  });

  it("6c-2. a JSON-string array is parsed then canonicalised", async () => {
    // '["tag-red","blue"]' (ids/case-variants in a stringified array) →
    // parsed to a real array → resolved to labels.
    const { rpc } = await runUpdateRowValue(
      multiSelectProp(),
      '["tag-red","blue"]',
    );
    expect(rpc.mock.calls[0][1].p_value).toEqual(["Red", "Blue"]);
  });

  it("6c-3. a single non-comma string is still wrapped into one label", async () => {
    const { rpc } = await runUpdateRowValue(multiSelectProp(), "tag-green");
    expect(rpc.mock.calls[0][1].p_value).toEqual(["Green"]);
  });

  it("6d. an empty string → empty array (not ['']);", async () => {
    const { rpc } = await runUpdateRowValue(multiSelectProp(), "");
    expect(rpc.mock.calls[0][1].p_value).toEqual([]);
  });

  it("6e. unknown member in an array passes through unchanged alongside resolved ones", async () => {
    const { rpc } = await runUpdateRowValue(multiSelectProp(), [
      "tag-red",
      "Purple", // unknown
    ]);
    expect(rpc.mock.calls[0][1].p_value).toEqual(["Red", "Purple"]);
  });
});

// ===========================================================================
// createDatabaseRow — initial values are normalised
// ===========================================================================
describe("createDatabaseRow — initial values normalised before write", () => {
  it("7. values:[{value:'status-done'}] writes the label 'Done' via rpc", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    const supabase = makeSeqSupabase(
      {
        workspace_pages: [
          // parent lookup (.single)
          { data: { teamspace_id: "ts-1", org_id: "org-1" } },
          // max-position probe (awaited array)
          { data: [{ position: 0 }] },
          // insert().select().single()
          { data: { id: "row-1", title: "New Row" } },
        ],
        // normalizeRowValueForWrite property lookup (one per value)
        database_properties: [statusProp()],
      },
      { rpc },
    );

    const res = await createDatabaseRow(
      {
        database_id: "db-page-1",
        title: "New Row",
        values: [{ property_id: "prop-1", value: "status-done" }],
      },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();
    expect(rpc).toHaveBeenCalledWith("patch_database_row_property", {
      p_row_id: "row-1",
      p_property_id: "prop-1",
      p_value: "Done",
    });
  });
});

// ===========================================================================
// createPageFromTemplate — template default select values normalised
// ===========================================================================
describe("createPageFromTemplate — template defaults normalised into database_rows", () => {
  it("8. a template default status value lands as the label in the properties JSONB", async () => {
    const captured: Captured[] = [];
    // Template default_properties is keyed by property NAME; the handler maps
    // name → id via database_properties(id,name), then normalises each value.
    const supabase = makeSeqSupabase(
      {
        workspace_templates: [
          {
            data: {
              id: "tpl-1",
              name: "Bug",
              database_id: "db-1",
              icon: null,
              content: [],
              default_properties: { Status: "status-done" },
              child_pages: [],
            },
          },
        ],
        workspace_pages: [
          // row page insert().select().single()
          { data: { id: "row-page-1" } },
        ],
        // First database_properties query: name→id map (id,name).
        // Then normalizeRowValueForWrite does its own database_properties
        // lookup (type,options) for prop-status.
        database_properties: [
          { data: [{ id: "prop-status", name: "Status" }] },
          statusProp(),
        ],
        // database_rows properties UPDATE result
        database_rows: [{ data: null, error: null }],
      },
      { captured },
    );

    const res = await createPageFromTemplate(
      { template_id: "tpl-1", title: "My Bug" },
      ctx,
      supabase as never,
    );
    expect(res.error).toBeUndefined();

    const dbRowsUpdate = captured.find(
      (c) => c.table === "database_rows" && c.op === "update",
    );
    expect(dbRowsUpdate).toBeDefined();
    const props = (dbRowsUpdate!.payload as { properties?: Record<string, unknown> })
      .properties;
    expect(props).toBeDefined();
    // The label, NOT the id "status-done", is persisted.
    expect(props!["prop-status"]).toBe("Done");
  });
});
