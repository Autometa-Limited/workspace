import { describe, it, expect, vi, beforeEach } from "vitest";

// Same stub surface as teamspace-invite.test.ts — workspace.ts imports
// getCurrentUser + createAdminClient at load, dynamically imports sendEmail.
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
  inviteWorkspaceMemberByEmail,
  getWorkspacePendingInvites,
  cancelWorkspaceInvite,
} from "../workspace";

type Resp = { data?: unknown; error?: unknown };
type EqCall = { table: string; field: string; value: unknown };
type IsCall = { table: string; field: string; value: unknown };
type OpCall = { table: string; op: string; payload: unknown };

function makeSupabase(
  byTable: Record<string, Resp>,
  recorder: { eqs: EqCall[]; iss: IsCall[]; ops: OpCall[] },
) {
  function builder(table: string) {
    const resp: Resp = byTable[table] ?? { data: null, error: null };
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "neq", "ilike", "order", "limit"]) {
      chain[m] = () => chain;
    }
    chain.eq = (field: string, value: unknown) => {
      recorder.eqs.push({ table, field, value });
      return chain;
    };
    chain.is = (field: string, value: unknown) => {
      recorder.iss.push({ table, field, value });
      return chain;
    };
    chain.insert = (payload: unknown) => {
      recorder.ops.push({ table, op: "insert", payload });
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
  return { eqs: [] as EqCall[], iss: [] as IsCall[], ops: [] as OpCall[] };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  h.getCurrentUser.mockResolvedValue(USER);
  h.sendEmail.mockResolvedValue(true);
});

describe("inviteWorkspaceMemberByEmail", () => {
  it("unknown email → inserts a NULL-teamspace pending invite + sends email, returns invited", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        people: { data: null, error: null }, // not an existing member
        workspace_teamspace_invites: { data: null, error: null },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await inviteWorkspaceMemberByEmail("New@Stranger.io");

    expect(res).toEqual({ ok: true, status: "invited" });
    const inviteOp = r.ops.find(
      (o) => o.table === "workspace_teamspace_invites" && o.op === "insert",
    );
    expect(inviteOp).toBeDefined();
    expect(inviteOp?.payload).toMatchObject({
      org_id: "org-1",
      teamspace_id: null, // ← workspace-level
      email: "new@stranger.io",
      invited_by: "person-1",
      status: "pending",
    });
    expect(h.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "new@stranger.io" }),
    );
  });

  it("email already an active org member → already_member, no insert, no email", async () => {
    const r = rec();
    const supabase = makeSupabase(
      { people: { data: { id: "person-2" }, error: null } },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await inviteWorkspaceMemberByEmail("bob@acme.com");

    expect(res.ok).toBe(true);
    expect(res.status).toBe("already_member");
    expect(
      r.ops.find((o) => o.table === "workspace_teamspace_invites"),
    ).toBeUndefined();
    expect(h.sendEmail).not.toHaveBeenCalled();
  });

  it("invalid email → error, no insert, no email", async () => {
    const r = rec();
    h.createAdminClient.mockResolvedValue(makeSupabase({}, r));
    const res = await inviteWorkspaceMemberByEmail("not-an-email");
    expect(res.ok).toBe(false);
    expect(res.status).toBe("error");
    expect(r.ops).toHaveLength(0);
    expect(h.sendEmail).not.toHaveBeenCalled();
  });

  it("sendEmail returns false (SMTP off) → error with message", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        people: { data: null, error: null },
        workspace_teamspace_invites: { data: null, error: null },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);
    h.sendEmail.mockResolvedValue(false);

    const res = await inviteWorkspaceMemberByEmail("new@stranger.io");
    expect(res.ok).toBe(false);
    expect(res.status).toBe("error");
  });

  it("pending-invite insert errors 42P01 → still sends, returns invited", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        people: { data: null, error: null },
        workspace_teamspace_invites: {
          data: null,
          error: { code: "42P01", message: "relation does not exist" },
        },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await inviteWorkspaceMemberByEmail("new@stranger.io");
    expect(res).toEqual({ ok: true, status: "invited" });
    expect(h.sendEmail).toHaveBeenCalledTimes(1);
  });

  it("not signed in → error", async () => {
    h.getCurrentUser.mockResolvedValue(null);
    const res = await inviteWorkspaceMemberByEmail("bob@acme.com");
    expect(res.ok).toBe(false);
    expect(res.status).toBe("error");
  });
});

describe("getWorkspacePendingInvites", () => {
  it("returns mapped org-level pending rows, scoped to org + NULL teamspace + pending", async () => {
    const r = rec();
    const rows = [
      { id: "inv-1", email: "a@x.io", created_at: "2026-01-01T00:00:00Z" },
    ];
    const supabase = makeSupabase(
      { workspace_teamspace_invites: { data: rows, error: null } },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await getWorkspacePendingInvites();
    expect(res).toEqual(rows);
    expect(
      r.eqs.some((e) => e.field === "org_id" && e.value === "org-1"),
    ).toBe(true);
    expect(
      r.eqs.some((e) => e.field === "status" && e.value === "pending"),
    ).toBe(true);
    // NULL-teamspace filter applied.
    expect(
      r.iss.some((i) => i.field === "teamspace_id" && i.value === null),
    ).toBe(true);
  });

  it("missing table (42P01) → []", async () => {
    const r = rec();
    const supabase = makeSupabase(
      {
        workspace_teamspace_invites: {
          data: null,
          error: { code: "42P01", message: "relation does not exist" },
        },
      },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);
    expect(await getWorkspacePendingInvites()).toEqual([]);
  });

  it("not signed in → []", async () => {
    h.getCurrentUser.mockResolvedValue(null);
    expect(await getWorkspacePendingInvites()).toEqual([]);
  });
});

describe("cancelWorkspaceInvite", () => {
  it("deletes scoped by id + org + NULL teamspace → true", async () => {
    const r = rec();
    const supabase = makeSupabase(
      { workspace_teamspace_invites: { data: null, error: null } },
      r,
    );
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await cancelWorkspaceInvite("inv-1");
    expect(res).toBe(true);
    expect(
      r.ops.find(
        (o) => o.table === "workspace_teamspace_invites" && o.op === "delete",
      ),
    ).toBeDefined();
    expect(r.eqs.some((e) => e.field === "id" && e.value === "inv-1")).toBe(
      true,
    );
    expect(r.eqs.some((e) => e.field === "org_id" && e.value === "org-1")).toBe(
      true,
    );
    expect(
      r.iss.some((i) => i.field === "teamspace_id" && i.value === null),
    ).toBe(true);
  });

  it("delete error (non-42P01) → false", async () => {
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
    expect(await cancelWorkspaceInvite("inv-1")).toBe(false);
  });

  it("not signed in → false", async () => {
    h.getCurrentUser.mockResolvedValue(null);
    expect(await cancelWorkspaceInvite("inv-1")).toBe(false);
  });
});
