import { describe, it, expect, vi, beforeEach } from "vitest";

// updateRowValue is the SINGLE source for person-property assignment
// notifications — every inline surface (table / board / calendar) and the row
// detail page funnel through it, so the assignee gets notified no matter where
// the edit happened. Before, only the detail page notified (client-side), so
// inline assigns pinged nobody.
//
// These tests pin the contract that must survive future latency work:
//   - only NEWLY-added people are notified (not those already on the cell)
//   - the actor never self-notifies
//   - non-person property edits never notify
//   - the fan-out runs in after() (post-response) so it stays off the write's
//     critical path — we assert it fires via the captured after() callbacks.

const h = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  createAdminClient: vi.fn(),
  createNotification: vi.fn().mockResolvedValue(undefined),
  sendWorkspaceAlert: vi.fn().mockResolvedValue(undefined),
  broadcastPageUpdate: vi.fn().mockResolvedValue(undefined),
  afterCbs: [] as Promise<unknown>[],
}));

vi.mock("@/lib/data/common", () => ({
  getCurrentUser: h.getCurrentUser,
  // getCurrentUserForOrg is imported alongside in workspace.ts.
  getCurrentUserForOrg: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: h.createAdminClient,
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
  // workspace.ts wraps several readers in unstable_cache at module load —
  // passthrough so the wrapped fn just runs.
  unstable_cache: (fn: unknown) => fn,
}));
vi.mock("next/server", () => ({
  // Run the deferred callback immediately, recording its promise so the test
  // can await the fan-out before asserting.
  after: (cb: () => Promise<unknown>) => h.afterCbs.push(Promise.resolve(cb())),
}));
vi.mock("@/lib/realtime/broadcast", () => ({
  broadcastPageUpdate: h.broadcastPageUpdate,
}));
vi.mock("@/lib/workspace/notify", () => ({
  createNotification: h.createNotification,
  sendWorkspaceAlert: h.sendWorkspaceAlert,
}));

import { updateRowValue } from "../workspace";

type Resp = { data?: unknown; error?: unknown };

function makeSupabase(byTable: Record<string, Resp[]>) {
  const q: Record<string, Resp[]> = {};
  for (const [t, rs] of Object.entries(byTable)) q[t] = [...rs];
  const next = (t: string): Resp =>
    q[t]?.length ? (q[t].shift() as Resp) : { data: null };
  function b(table: string) {
    const c: Record<string, unknown> = {};
    for (const m of ["select", "eq", "neq", "order", "limit"]) c[m] = () => c;
    c.single = async () => next(table);
    c.maybeSingle = async () => next(table);
    c.then = (resolve: (v: Resp) => unknown) => resolve(next(table));
    return c;
  }
  return {
    from: (t: string) => b(t),
    // patch_database_row_property succeeds; no other rpc is reached for an
    // org_owner (getViewerAccessForPage short-circuits without get_page_ancestors).
    rpc: async () => ({ error: null }),
  };
}

async function flushAfter() {
  await Promise.all(h.afterCbs);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.afterCbs = [];
  // org_owner → canEditWorkspacePage needs only the is_locked read.
  h.getCurrentUser.mockResolvedValue({
    id: "owner",
    name: "Olive Owner",
    role: "org_owner",
    org_id: "org-1",
    team_ids: [],
  });
});

// Build the table response queue shared across the two createAdminClient
// consumers (canEditWorkspacePage, then updateRowValue body).
function supabaseFor(opts: {
  propType: string;
  oldValue: unknown;
}) {
  return makeSupabase({
    workspace_pages: [
      { data: { is_locked: false } }, // canEditWorkspacePage
      { data: { parent_id: "db-1", title: "Ticket A" } }, // broadcast meta + title
    ],
    database_properties: [{ data: { type: opts.propType, options: null } }],
    database_rows: [{ data: { properties: { "p-1": opts.oldValue } } }],
  });
}

describe("updateRowValue — person assignment notifications", () => {
  it("notifies only newly-added assignees (existing + self excluded)", async () => {
    h.createAdminClient.mockResolvedValue(
      supabaseFor({ propType: "person", oldValue: ["already"] }),
    );

    // New value: keep 'already', add 'newbie' and the actor 'owner'.
    const ok = await updateRowValue("row-1", "p-1", [
      "already",
      "newbie",
      "owner",
    ]);
    expect(ok).toBe(true);
    await flushAfter();

    // Only 'newbie' is notified: 'already' was present, 'owner' is the actor.
    const recipients = h.createNotification.mock.calls.map((c) => c[0]);
    expect(recipients).toEqual(["newbie"]);

    const [, orgId, type, title] = h.createNotification.mock.calls[0];
    expect(orgId).toBe("org-1");
    expect(type).toBe("workspace_assigned");
    expect(title).toContain("Olive Owner");
    expect(title).toContain("Ticket A");

    // Channel/email fan-out fires once with the same single recipient.
    expect(h.sendWorkspaceAlert).toHaveBeenCalledTimes(1);
    expect(h.sendWorkspaceAlert.mock.calls[0][3]).toEqual(["newbie"]);
  });

  it("does not notify when nobody new was added", async () => {
    h.createAdminClient.mockResolvedValue(
      supabaseFor({ propType: "person", oldValue: ["already"] }),
    );

    const ok = await updateRowValue("row-1", "p-1", ["already"]);
    expect(ok).toBe(true);
    await flushAfter();

    expect(h.createNotification).not.toHaveBeenCalled();
    expect(h.sendWorkspaceAlert).not.toHaveBeenCalled();
  });

  it("never notifies for a non-person property edit", async () => {
    h.createAdminClient.mockResolvedValue(
      supabaseFor({ propType: "text", oldValue: "old" }),
    );

    const ok = await updateRowValue("row-1", "p-1", "new text");
    expect(ok).toBe(true);
    await flushAfter();

    expect(h.createNotification).not.toHaveBeenCalled();
    expect(h.sendWorkspaceAlert).not.toHaveBeenCalled();
  });
});
