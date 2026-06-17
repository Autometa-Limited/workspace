import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Module stubs.
//
// workspace.ts imports getCurrentUser from "@/lib/data/common" and
// createAdminClient from "@/lib/supabase/server" at module load. It
// dynamically imports "@/lib/email" (sendEmail) and "next/cache"
// (revalidatePath/updateTag) inside the invite path.
//
// We hoist vi.fn() handles so the per-test setup can control return values.
// ---------------------------------------------------------------------------
const h = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  createAdminClient: vi.fn(),
  sendEmail: vi.fn(),
}));

vi.mock("@/lib/data/common", () => ({
  getCurrentUser: h.getCurrentUser,
  getCurrentUserForOrg: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: h.createAdminClient,
}));

vi.mock("@/lib/email", () => ({
  sendEmail: h.sendEmail,
}));

vi.mock("next/cache", () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

// Other heavy modules pulled in transitively by workspace.ts — stub so the
// import graph stays cheap and side-effect free at load time.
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
  inviteTeamspaceMemberByEmail,
  getTeamspacePendingInvites,
  cancelTeamspaceInvite,
} from "../workspace";

// ---------------------------------------------------------------------------
// Chainable Supabase stub. Responses are configured per-table; the same resp
// object backs .single()/.maybeSingle() and an awaited builder (.then), which
// is how insert/update/delete results are surfaced. Every .eq() and every
// insert/update/delete op is recorded so org-scoping + write assertions can
// inspect them.
// ---------------------------------------------------------------------------
type Resp = { data?: unknown; error?: unknown };
type EqCall = { table: string; field: string; value: unknown };
type OpCall = { table: string; op: string; payload: unknown };

function makeSupabase(
  byTable: Record<string, Resp>,
  recorder: { eqs: EqCall[]; ops: OpCall[] },
) {
  function builder(table: string) {
    const resp: Resp = byTable[table] ?? { data: null, error: null };
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "is", "neq", "ilike", "order", "limit"]) {
      chain[m] = () => chain;
    }
    chain.eq = (field: string, value: unknown) => {
      recorder.eqs.push({ table, field, value });
      return chain;
    };
    chain.insert = (payload: unknown) => {
      recorder.ops.push({ table, op: "insert", payload });
      return chain;
    };
    chain.upsert = (payload: unknown) => {
      recorder.ops.push({ table, op: "upsert", payload });
      return chain;
    };
    chain.update = (payload: unknown) => {
      recorder.ops.push({ table, op: "update", payload });
      return chain;
    };
    chain.delete = () => {
      recorder.ops.push({ table, op: "delete", payload: null });
      return chain;
    };
    chain.single = async () => resp;
    chain.maybeSingle = async () => resp;
    chain.then = (resolve: (v: Resp) => unknown) => resolve(resp);
    return chain;
  }
  return { from: (t: string) => builder(t), rpc: vi.fn() };
}

const USER = {
  id: "person-1",
  name: "Caller One",
  org_id: "org-1",
  org_name: "Acme",
};

function rec() {
  return { eqs: [] as EqCall[], ops: [] as OpCall[] };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  h.getCurrentUser.mockResolvedValue(USER);
  h.sendEmail.mockResolvedValue(true);
});

// ===========================================================================
// inviteTeamspaceMemberByEmail
// ===========================================================================
describe("inviteTeamspaceMemberByEmail", () => {
  it("1. existing active org person → added, inserts member, best-effort email", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        workspace_teamspaces: {
          data: { id: "ts-1", name: "Design", org_id: "org-1" },
        },
        people: {
          data: { id: "person-2", name: "Bob", email: "bob@acme.com" },
        },
        workspace_teamspace_members: { data: null, error: null },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await inviteTeamspaceMemberByEmail("ts-1", "Bob@Acme.com");

    expect(res).toEqual({ ok: true, status: "added" });
    // Wrote into the members junction.
    const memberOp = r.ops.find(
      (o) => o.table === "workspace_teamspace_members",
    );
    expect(memberOp).toBeDefined();
    expect(memberOp?.payload).toMatchObject({
      teamspace_id: "ts-1",
      person_id: "person-2",
      added_by: "person-1",
    });
    // No pending-invite row on the add path.
    expect(
      r.ops.find((o) => o.table === "workspace_teamspace_invites"),
    ).toBeUndefined();
    // Best-effort notification sent.
    expect(h.sendEmail).toHaveBeenCalledTimes(1);
    expect(h.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "bob@acme.com" }),
    );
  });

  it("1b. email-send failure on add path does NOT change the 'added' result", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        workspace_teamspaces: {
          data: { id: "ts-1", name: "Design", org_id: "org-1" },
        },
        people: {
          data: { id: "person-2", name: "Bob", email: "bob@acme.com" },
        },
        workspace_teamspace_members: { data: null, error: null },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);
    // Throwing sendEmail must be swallowed by the try/catch on the add path.
    h.sendEmail.mockRejectedValue(new Error("smtp down"));

    const res = await inviteTeamspaceMemberByEmail("ts-1", "bob@acme.com");

    expect(res).toEqual({ ok: true, status: "added" });
  });

  it("2. unknown email → inserts pending invite + sends invite, returns invited", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        workspace_teamspaces: {
          data: { id: "ts-1", name: "Design", org_id: "org-1" },
        },
        people: { data: null, error: null },
        workspace_teamspace_invites: { data: null, error: null },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await inviteTeamspaceMemberByEmail("ts-1", "new@stranger.io");

    expect(res).toEqual({ ok: true, status: "invited" });
    // Recorded the pending invite (status pending, org-scoped).
    const inviteOp = r.ops.find(
      (o) => o.table === "workspace_teamspace_invites" && o.op === "insert",
    );
    expect(inviteOp).toBeDefined();
    expect(inviteOp?.payload).toMatchObject({
      org_id: "org-1",
      teamspace_id: "ts-1",
      email: "new@stranger.io",
      invited_by: "person-1",
      status: "pending",
    });
    // Invite email sent to the unknown address.
    expect(h.sendEmail).toHaveBeenCalledTimes(1);
    expect(h.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "new@stranger.io" }),
    );
    // No member junction write on the invite path.
    expect(
      r.ops.find((o) => o.table === "workspace_teamspace_members"),
    ).toBeUndefined();
  });

  it("3. invalid email format → error, no insert and no send", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        workspace_teamspaces: {
          data: { id: "ts-1", name: "Design", org_id: "org-1" },
        },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await inviteTeamspaceMemberByEmail("ts-1", "not-an-email");

    expect(res.ok).toBe(false);
    expect(res.status).toBe("error");
    expect(r.ops).toHaveLength(0);
    expect(h.sendEmail).not.toHaveBeenCalled();
  });

  it("4. sendEmail returns false on invite path (SMTP not configured) → error w/ message", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        workspace_teamspaces: {
          data: { id: "ts-1", name: "Design", org_id: "org-1" },
        },
        people: { data: null, error: null },
        workspace_teamspace_invites: { data: null, error: null },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);
    h.sendEmail.mockResolvedValue(false);

    const res = await inviteTeamspaceMemberByEmail("ts-1", "new@stranger.io");

    expect(res.ok).toBe(false);
    expect(res.status).toBe("error");
    expect(typeof res.message).toBe("string");
    expect(res.message && res.message.length).toBeGreaterThan(0);
  });

  it("5. pending-invite insert errors with 42P01 → still sends invite, returns invited, does not throw", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        workspace_teamspaces: {
          data: { id: "ts-1", name: "Design", org_id: "org-1" },
        },
        people: { data: null, error: null },
        workspace_teamspace_invites: {
          data: null,
          error: { code: "42P01", message: "relation does not exist" },
        },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await inviteTeamspaceMemberByEmail("ts-1", "new@stranger.io");

    expect(res).toEqual({ ok: true, status: "invited" });
    expect(h.sendEmail).toHaveBeenCalledTimes(1);
  });

  it("org-scoping: teamspace in another org → error, no lookups proceed", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        workspace_teamspaces: {
          data: { id: "ts-1", name: "Design", org_id: "org-2" },
        },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await inviteTeamspaceMemberByEmail("ts-1", "bob@acme.com");

    expect(res.ok).toBe(false);
    expect(res.status).toBe("error");
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(r.ops).toHaveLength(0);
  });

  it("not signed in → error", async () => {
    h.getCurrentUser.mockResolvedValue(null);
    const res = await inviteTeamspaceMemberByEmail("ts-1", "bob@acme.com");
    expect(res.ok).toBe(false);
    expect(res.status).toBe("error");
  });
});

// ===========================================================================
// getTeamspacePendingInvites
// ===========================================================================
describe("getTeamspacePendingInvites", () => {
  it("returns mapped pending invite rows", async () => {
    const r = rec();
    const rows = [
      { id: "inv-1", email: "a@x.io", created_at: "2026-01-01T00:00:00Z" },
      { id: "inv-2", email: "b@x.io", created_at: "2026-01-02T00:00:00Z" },
    ];
    const supabase = makeSupabase(
      {
        workspace_teamspaces: { data: { id: "ts-1", org_id: "org-1" } },
        workspace_teamspace_invites: { data: rows, error: null },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await getTeamspacePendingInvites("ts-1");

    expect(res).toEqual(rows);
    // Scoped to the teamspace and status=pending.
    expect(
      r.eqs.some(
        (e) =>
          e.table === "workspace_teamspace_invites" &&
          e.field === "teamspace_id" &&
          e.value === "ts-1",
      ),
    ).toBe(true);
    expect(
      r.eqs.some(
        (e) =>
          e.table === "workspace_teamspace_invites" &&
          e.field === "status" &&
          e.value === "pending",
      ),
    ).toBe(true);
  });

  it("missing invites table (42P01) → returns []", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        workspace_teamspaces: { data: { id: "ts-1", org_id: "org-1" } },
        workspace_teamspace_invites: {
          data: null,
          error: { code: "42P01", message: "relation does not exist" },
        },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await getTeamspacePendingInvites("ts-1");
    expect(res).toEqual([]);
  });

  it("org-scoping: teamspace in another org → []", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        workspace_teamspaces: { data: { id: "ts-1", org_id: "org-2" } },
        workspace_teamspace_invites: {
          data: [{ id: "inv-1", email: "a@x.io", created_at: "t" }],
          error: null,
        },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await getTeamspacePendingInvites("ts-1");
    expect(res).toEqual([]);
  });

  it("not signed in → []", async () => {
    h.getCurrentUser.mockResolvedValue(null);
    const res = await getTeamspacePendingInvites("ts-1");
    expect(res).toEqual([]);
  });
});

// ===========================================================================
// cancelTeamspaceInvite
// ===========================================================================
describe("cancelTeamspaceInvite", () => {
  it("deletes the invite when in the caller's org → true", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        workspace_teamspace_invites: {
          data: {
            id: "inv-1",
            teamspace_id: "ts-1",
            workspace_teamspaces: { org_id: "org-1" },
          },
          error: null,
        },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await cancelTeamspaceInvite("inv-1");

    expect(res).toBe(true);
    const delOp = r.ops.find(
      (o) => o.table === "workspace_teamspace_invites" && o.op === "delete",
    );
    expect(delOp).toBeDefined();
    expect(
      r.eqs.some(
        (e) =>
          e.table === "workspace_teamspace_invites" &&
          e.field === "id" &&
          e.value === "inv-1",
      ),
    ).toBe(true);
  });

  it("org-scoping: invite's teamspace in another org → false, no delete", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        workspace_teamspace_invites: {
          data: {
            id: "inv-1",
            teamspace_id: "ts-1",
            workspace_teamspaces: { org_id: "org-2" },
          },
          error: null,
        },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await cancelTeamspaceInvite("inv-1");

    expect(res).toBe(false);
    expect(
      r.ops.find((o) => o.op === "delete"),
    ).toBeUndefined();
  });

  it("invite not found → false", async () => {
    const r = rec();
    const supabase = makeSupabase(
      { workspace_teamspace_invites: { data: null, error: null } },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await cancelTeamspaceInvite("inv-1");
    expect(res).toBe(false);
  });

  it("load error (non-42P01) → false", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        workspace_teamspace_invites: {
          data: null,
          error: { code: "XX000", message: "boom" },
        },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await cancelTeamspaceInvite("inv-1");
    expect(res).toBe(false);
  });

  it("not signed in → false", async () => {
    h.getCurrentUser.mockResolvedValue(null);
    const res = await cancelTeamspaceInvite("inv-1");
    expect(res).toBe(false);
  });
});
