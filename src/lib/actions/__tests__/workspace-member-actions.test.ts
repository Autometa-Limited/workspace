import { describe, it, expect, vi, beforeEach } from "vitest";

// workspace.ts imports getCurrentUser from "@/lib/data/common" and
// createAdminClient from "@/lib/supabase/server" at load, and dynamically
// imports sendEmail. Same stub surface as workspace-invite.test.ts.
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
vi.mock("@/lib/email", () => ({ sendEmail: h.sendEmail }));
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
      _flag: string,
      _used: boolean,
      _label: string,
      fn: () => Promise<unknown>,
    ) => fn(),
  ),
}));

import {
  inviteWorkspaceMembers,
  removeWorkspaceMember,
  addTeamspaceMember,
  setTeamspaceMemberRole,
  setTeamspaceMemberExpiry,
  setWorkspaceMemberExpiry,
} from "../workspace";

// ---------------------------------------------------------------------------
// Sequenced supabase stub: each table has a queue of responses consumed by the
// terminal (.single/.maybeSingle/await). insert/update/delete/upsert recorded.
// Supports select/eq/is/in/ilike/neq/order/limit (chainable) + terminals.
// ---------------------------------------------------------------------------
type Resp = { data?: unknown; error?: unknown };
type Op = { table: string; op: string; payload: unknown };
type Rec = { ops: Op[]; fromCalls?: string[] };

function makeSupabase(
  byTable: Record<string, Resp[]>,
  rec: Rec,
) {
  const queues: Record<string, Resp[]> = {};
  for (const [t, rs] of Object.entries(byTable)) queues[t] = [...rs];
  const next = (t: string): Resp =>
    queues[t]?.length ? (queues[t].shift() as Resp) : { data: null };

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
    chain.delete = () => {
      rec.ops.push({ table, op: "delete", payload: null });
      return chain;
    };
    chain.single = async () => next(table);
    chain.maybeSingle = async () => next(table);
    chain.then = (resolve: (v: Resp) => unknown) => resolve(next(table));
    return chain;
  }
  return {
    from: (t: string) => {
      rec.fromCalls?.push(t);
      return builder(t);
    },
    rpc: vi.fn(),
  };
}

const OWNER = {
  id: "person-1",
  name: "Owner One",
  org_id: "org-1",
  org_name: "Acme",
  role: "org_owner",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  h.getCurrentUser.mockResolvedValue(OWNER);
  h.sendEmail.mockResolvedValue(true);
});

// ===========================================================================
// inviteWorkspaceMembers (bulk)
// ===========================================================================
describe("inviteWorkspaceMembers", () => {
  it("invites multiple NEW emails in ONE people read + ONE batched invite insert", async () => {
    const rec: Rec = { ops: [], fromCalls: [] };
    const supabase = makeSupabase(
      {
        // One batched membership lookup (no existing members), one batched insert.
        people: [{ data: [] }],
        workspace_teamspace_invites: [{ error: null }],
      },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await inviteWorkspaceMembers(["a@x.io", "b@x.io"]);

    expect(res.ok).toBe(true);
    expect(res.invited).toBe(2);
    expect(res.added).toBe(0);

    // Perf guarantee: exactly ONE people round-trip, not one-per-email.
    expect(rec.fromCalls?.filter((t) => t === "people")).toHaveLength(1);

    // Perf guarantee: ONE batch insert carrying both org-level invite rows.
    const inviteInserts = rec.ops.filter(
      (o) => o.table === "workspace_teamspace_invites" && o.op === "insert",
    );
    expect(inviteInserts).toHaveLength(1);
    expect(Array.isArray(inviteInserts[0].payload)).toBe(true);
    expect(inviteInserts[0].payload).toHaveLength(2);
    // Org-level invite: teamspace_id NULL, scoped to caller's org.
    expect((inviteInserts[0].payload as unknown[])[0]).toMatchObject({
      org_id: "org-1",
      teamspace_id: null,
      status: "pending",
    });
    expect(h.sendEmail).toHaveBeenCalledTimes(2);
  });

  it("existing member is counted as added, not invited (no insert, no email)", async () => {
    const rec: Rec = { ops: [], fromCalls: [] };
    const supabase = makeSupabase(
      { people: [{ data: [{ id: "person-2", email: "bob@acme.com" }] }] },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await inviteWorkspaceMembers(["bob@acme.com"]);

    expect(res.added).toBe(1);
    expect(res.invited).toBe(0);
    expect(
      rec.ops.find((o) => o.table === "workspace_teamspace_invites"),
    ).toBeUndefined();
    expect(h.sendEmail).not.toHaveBeenCalled();
  });

  it("existing member + teamspaces → ONE batched member upsert (member × ts rows)", async () => {
    const rec: Rec = { ops: [], fromCalls: [] };
    const supabase = makeSupabase(
      {
        workspace_teamspaces: [{ data: [{ id: "ts-1" }, { id: "ts-2" }] }],
        people: [{ data: [{ id: "person-2", email: "bob@acme.com" }] }],
        workspace_teamspace_members: [{ error: null }],
      },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await inviteWorkspaceMembers(["bob@acme.com"], ["ts-1", "ts-2"]);

    expect(res.added).toBe(1);
    const upserts = rec.ops.filter(
      (o) => o.table === "workspace_teamspace_members" && o.op === "upsert",
    );
    // Single upsert, 1 member × 2 teamspaces = 2 rows.
    expect(upserts).toHaveLength(1);
    expect(upserts[0].payload).toHaveLength(2);
    expect((upserts[0].payload as unknown[])[0]).toMatchObject({
      teamspace_id: "ts-1",
      person_id: "person-2",
    });
  });

  it("dedupes + drops invalid emails before sending", async () => {
    const rec: Rec = { ops: [], fromCalls: [] };
    const supabase = makeSupabase(
      { people: [{ data: [] }], workspace_teamspace_invites: [{ error: null }] },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    // "not-an-email" dropped; the duplicate collapses to one.
    const res = await inviteWorkspaceMembers([
      "dup@x.io",
      "DUP@x.io",
      "not-an-email",
    ]);

    expect(res.invited).toBe(1);
    expect(h.sendEmail).toHaveBeenCalledTimes(1);
  });

  it("re-invite (duplicate pending) falls back to per-row insert, still sends email", async () => {
    const rec: Rec = { ops: [], fromCalls: [] };
    const supabase = makeSupabase(
      {
        people: [{ data: [] }],
        workspace_teamspace_invites: [
          { error: { code: "23505" } }, // batch insert hits the dup
          { error: { code: "23505" } }, // per-row fallback dup (swallowed)
        ],
      },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await inviteWorkspaceMembers(["dup@x.io"]);

    // Email still sent → invited; the duplicate never throws.
    expect(res.invited).toBe(1);
    const inserts = rec.ops.filter(
      (o) => o.table === "workspace_teamspace_invites" && o.op === "insert",
    );
    // batch (array payload) + per-row fallback (object payload) = 2 ops.
    expect(inserts).toHaveLength(2);
    expect(Array.isArray(inserts[0].payload)).toBe(true);
    expect(Array.isArray(inserts[1].payload)).toBe(false);
  });

  it("no valid emails → ok:false with an error", async () => {
    h.createAdminClient.mockResolvedValue(makeSupabase({}, { ops: [] }));
    const res = await inviteWorkspaceMembers(["nope", ""]);
    expect(res.ok).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);
  });

  it("email send failure is reported in errors (invited not incremented)", async () => {
    const rec: Rec = { ops: [], fromCalls: [] };
    const supabase = makeSupabase(
      { people: [{ data: [] }], workspace_teamspace_invites: [{ error: null }] },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);
    h.sendEmail.mockResolvedValue(false);

    const res = await inviteWorkspaceMembers(["a@x.io"]);
    expect(res.invited).toBe(0);
    expect(res.errors).toHaveLength(1);
  });

  it("not signed in → ok:false", async () => {
    h.getCurrentUser.mockResolvedValue(null);
    const res = await inviteWorkspaceMembers(["a@x.io"]);
    expect(res.ok).toBe(false);
  });
});

// ===========================================================================
// removeWorkspaceMember
// ===========================================================================
describe("removeWorkspaceMember", () => {
  it("owner removes a member: strips teamspace memberships + soft-deactivates", async () => {
    const rec = { ops: [] as Op[] };
    const supabase = makeSupabase(
      {
        // target lookup → in caller's org
        people: [
          { data: { id: "person-2", org_id: "org-1" } },
          { error: null }, // update result
        ],
        // org teamspaces list
        workspace_teamspaces: [{ data: [{ id: "ts-1" }, { id: "ts-2" }] }],
        workspace_teamspace_members: [{ error: null }], // delete result
      },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await removeWorkspaceMember("person-2");

    expect(res.ok).toBe(true);
    // Soft-delete: people update is_active=false.
    const upd = rec.ops.find((o) => o.table === "people" && o.op === "update");
    expect(upd?.payload).toMatchObject({ is_active: false });
    // Teamspace memberships deleted.
    expect(
      rec.ops.find(
        (o) => o.table === "workspace_teamspace_members" && o.op === "delete",
      ),
    ).toBeDefined();
  });

  it("rejects removing yourself", async () => {
    const rec = { ops: [] as Op[] };
    h.createAdminClient.mockResolvedValue(makeSupabase({}, rec));
    const res = await removeWorkspaceMember("person-1"); // === OWNER.id
    expect(res.ok).toBe(false);
    expect(rec.ops).toHaveLength(0);
  });

  it("non-owner is rejected", async () => {
    h.getCurrentUser.mockResolvedValue({ ...OWNER, role: "member" });
    const rec = { ops: [] as Op[] };
    h.createAdminClient.mockResolvedValue(makeSupabase({}, rec));
    const res = await removeWorkspaceMember("person-2");
    expect(res.ok).toBe(false);
    expect(rec.ops).toHaveLength(0);
  });

  it("target in a different org → not found, no writes", async () => {
    const rec = { ops: [] as Op[] };
    const supabase = makeSupabase(
      { people: [{ data: { id: "person-9", org_id: "org-OTHER" } }] },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);
    const res = await removeWorkspaceMember("person-9");
    expect(res.ok).toBe(false);
    expect(rec.ops.find((o) => o.op === "update")).toBeUndefined();
  });

  it("not signed in → false", async () => {
    h.getCurrentUser.mockResolvedValue(null);
    const res = await removeWorkspaceMember("person-2");
    expect(res.ok).toBe(false);
  });
});

// ===========================================================================
// addTeamspaceMember — role param
// ===========================================================================
describe("addTeamspaceMember", () => {
  it("upserts with the default 'member' role", async () => {
    const rec = { ops: [] as Op[] };
    const supabase = makeSupabase(
      { workspace_teamspace_members: [{ error: null }] },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const ok = await addTeamspaceMember("ts-1", "person-2");
    expect(ok).toBe(true);
    const up = rec.ops.find(
      (o) => o.table === "workspace_teamspace_members" && o.op === "upsert",
    );
    expect(up?.payload).toMatchObject({
      teamspace_id: "ts-1",
      person_id: "person-2",
      role: "member",
    });
  });

  it("upserts with an explicit 'owner' role", async () => {
    const rec = { ops: [] as Op[] };
    const supabase = makeSupabase(
      { workspace_teamspace_members: [{ error: null }] },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    await addTeamspaceMember("ts-1", "person-2", "owner");
    const up = rec.ops.find((o) => o.op === "upsert");
    expect((up?.payload as { role?: string }).role).toBe("owner");
  });
});

// ===========================================================================
// setTeamspaceMemberRole
// ===========================================================================
describe("setTeamspaceMemberRole", () => {
  it("updates the role when the teamspace is in the caller's org", async () => {
    const rec = { ops: [] as Op[] };
    const supabase = makeSupabase(
      {
        workspace_teamspaces: [{ data: { org_id: "org-1" } }],
        workspace_teamspace_members: [{ error: null }],
      },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const ok = await setTeamspaceMemberRole("ts-1", "person-2", "owner");
    expect(ok).toBe(true);
    const upd = rec.ops.find(
      (o) => o.table === "workspace_teamspace_members" && o.op === "update",
    );
    expect(upd?.payload).toMatchObject({ role: "owner" });
  });

  it("rejects when the teamspace belongs to another org (no update)", async () => {
    const rec = { ops: [] as Op[] };
    const supabase = makeSupabase(
      { workspace_teamspaces: [{ data: { org_id: "org-OTHER" } }] },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const ok = await setTeamspaceMemberRole("ts-1", "person-2", "owner");
    expect(ok).toBe(false);
    expect(rec.ops.find((o) => o.op === "update")).toBeUndefined();
  });

  it("not signed in → false", async () => {
    h.getCurrentUser.mockResolvedValue(null);
    const ok = await setTeamspaceMemberRole("ts-1", "person-2", "member");
    expect(ok).toBe(false);
  });
});

// ===========================================================================
// setTeamspaceMemberExpiry
// ===========================================================================
describe("setTeamspaceMemberExpiry", () => {
  it("updates expires_at when the teamspace is in the caller's org", async () => {
    const rec = { ops: [] as Op[] };
    const supabase = makeSupabase(
      {
        workspace_teamspaces: [{ data: { org_id: "org-1" } }],
        workspace_teamspace_members: [{ error: null }],
      },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const iso = "2099-01-01T00:00:00.000Z";
    const ok = await setTeamspaceMemberExpiry("ts-1", "person-2", iso);
    expect(ok).toBe(true);
    const upd = rec.ops.find(
      (o) => o.table === "workspace_teamspace_members" && o.op === "update",
    );
    expect(upd?.payload).toMatchObject({ expires_at: iso });
  });

  it("accepts null (permanent)", async () => {
    const rec = { ops: [] as Op[] };
    const supabase = makeSupabase(
      {
        workspace_teamspaces: [{ data: { org_id: "org-1" } }],
        workspace_teamspace_members: [{ error: null }],
      },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);
    const ok = await setTeamspaceMemberExpiry("ts-1", "person-2", null);
    expect(ok).toBe(true);
    const upd = rec.ops.find((o) => o.op === "update");
    expect((upd?.payload as { expires_at?: unknown }).expires_at).toBeNull();
  });

  it("rejects a teamspace in another org", async () => {
    const rec = { ops: [] as Op[] };
    const supabase = makeSupabase(
      { workspace_teamspaces: [{ data: { org_id: "org-OTHER" } }] },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);
    const ok = await setTeamspaceMemberExpiry("ts-1", "person-2", null);
    expect(ok).toBe(false);
    expect(rec.ops.find((o) => o.op === "update")).toBeUndefined();
  });
});

// ===========================================================================
// setWorkspaceMemberExpiry — owner-only
// ===========================================================================
describe("setWorkspaceMemberExpiry", () => {
  it("owner sets expiry on a member in their org", async () => {
    const rec = { ops: [] as Op[] };
    const supabase = makeSupabase(
      { people: [{ data: { id: "person-2", org_id: "org-1" } }, { error: null }] },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);
    const iso = "2099-01-01T00:00:00.000Z";
    const ok = await setWorkspaceMemberExpiry("person-2", iso);
    expect(ok).toBe(true);
    const upd = rec.ops.find((o) => o.table === "people" && o.op === "update");
    expect(upd?.payload).toMatchObject({ access_expires_at: iso });
  });

  it("rejects setting your own expiry", async () => {
    const rec = { ops: [] as Op[] };
    h.createAdminClient.mockResolvedValue(makeSupabase({}, rec));
    const ok = await setWorkspaceMemberExpiry("person-1", null); // OWNER.id
    expect(ok).toBe(false);
    expect(rec.ops).toHaveLength(0);
  });

  it("non-owner is rejected", async () => {
    h.getCurrentUser.mockResolvedValue({ ...OWNER, role: "member" });
    const rec = { ops: [] as Op[] };
    h.createAdminClient.mockResolvedValue(makeSupabase({}, rec));
    const ok = await setWorkspaceMemberExpiry("person-2", null);
    expect(ok).toBe(false);
    expect(rec.ops).toHaveLength(0);
  });

  it("rejects a target in another org", async () => {
    const rec = { ops: [] as Op[] };
    const supabase = makeSupabase(
      { people: [{ data: { id: "person-9", org_id: "org-OTHER" } }] },
      rec,
    );
    h.createAdminClient.mockResolvedValue(supabase);
    const ok = await setWorkspaceMemberExpiry("person-9", null);
    expect(ok).toBe(false);
    expect(rec.ops.find((o) => o.op === "update")).toBeUndefined();
  });
});
