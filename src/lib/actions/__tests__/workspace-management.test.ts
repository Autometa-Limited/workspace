import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  createClientMock,
  createAdminClientMock,
  getSelectedOrgIdMock,
  setSelectedOrgIdMock,
  setSelectedOrgSlugMock,
  clearSelectedOrgIdMock,
  getCurrentUserMock,
  getCurrentUserForOrgMock,
  ensureSelfServeWorkspaceMock,
  revalidatePathMock,
} = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  createAdminClientMock: vi.fn(),
  getSelectedOrgIdMock: vi.fn(),
  setSelectedOrgIdMock: vi.fn(),
  setSelectedOrgSlugMock: vi.fn(),
  clearSelectedOrgIdMock: vi.fn(),
  getCurrentUserMock: vi.fn(),
  getCurrentUserForOrgMock: vi.fn(),
  ensureSelfServeWorkspaceMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
  createAdminClient: createAdminClientMock,
}));
vi.mock("@/lib/stores/org-store", () => ({
  getSelectedOrgId: getSelectedOrgIdMock,
  setSelectedOrgId: setSelectedOrgIdMock,
  setSelectedOrgSlug: setSelectedOrgSlugMock,
  clearSelectedOrgId: clearSelectedOrgIdMock,
}));
vi.mock("@/lib/data/common", () => ({
  getCurrentUser: getCurrentUserMock,
}));
vi.mock("@/lib/actions/user", () => ({
  getCurrentUserForOrg: getCurrentUserForOrgMock,
}));
vi.mock("@/lib/actions/self-serve-onboard", () => ({
  ensureSelfServeWorkspace: ensureSelfServeWorkspaceMock,
}));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidatePath: revalidatePathMock,
}));

import {
  createWorkspace,
  renameWorkspace,
  deleteWorkspace,
} from "../organizations";

// Auth client stub: only auth.getUser() is used.
function makeAuthClient(user: unknown) {
  return {
    auth: {
      getUser: async () => ({ data: { user } }),
    },
  };
}

type Resp = { data: unknown; error?: unknown };

interface Captured {
  inserts: { table: string; payload: Record<string, unknown> }[];
  updates: { table: string; payload: Record<string, unknown> }[];
  deletes: { table: string }[];
}

function emptyCaptured(): Captured {
  return { inserts: [], updates: [], deletes: [] };
}

/**
 * Per-table chainable admin client.
 *
 * `responses[table]` is a queue: each terminal call (.maybeSingle()/.single())
 * shifts the next response, so a table answers differently across calls. A
 * non-array value is reused for every call on that table. The chain is also
 * thenable so `await admin.from(t).select(...).in(...).eq(...).order(...)`
 * (getOrganizations) shifts the next response too.
 */
function makeAdmin(
  responses: Record<string, Resp | Resp[]>,
  captured: Captured,
) {
  function nextResp(table: string): Resp {
    const r = responses[table];
    if (Array.isArray(r)) {
      return r.shift() ?? { data: null };
    }
    return r ?? { data: null };
  }

  function builder(table: string) {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "in", "ilike", "order", "limit"]) {
      chain[m] = () => chain;
    }
    chain.insert = (payload: Record<string, unknown>) => {
      captured.inserts.push({ table, payload });
      return chain;
    };
    chain.update = (payload: Record<string, unknown>) => {
      captured.updates.push({ table, payload });
      // update(...).eq(...) is awaited directly.
      return { eq: async () => ({ data: null, error: null }) };
    };
    chain.delete = () => {
      captured.deletes.push({ table });
      // delete().eq(...) is awaited directly.
      return { eq: async () => ({ data: null, error: null }) };
    };
    chain.single = async () => nextResp(table);
    chain.maybeSingle = async () => nextResp(table);
    chain.then = (resolve: (v: Resp) => unknown) => resolve(nextResp(table));
    return chain;
  }

  return {
    from: (t: string) => builder(t),
    rpc: vi.fn().mockResolvedValue({ error: null }),
  };
}

const authUser = {
  id: "auth-1",
  email: "jane@example.com",
  user_metadata: { full_name: "Jane Doe" },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

// ===========================================================================
// createWorkspace
// ===========================================================================
describe("createWorkspace", () => {
  it("not signed in (no user) → ok:false, never touches admin", async () => {
    createClientMock.mockResolvedValue(makeAuthClient(null));

    const res = await createWorkspace("My Space");

    expect(res).toEqual({ ok: false, error: "Not signed in" });
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("empty / whitespace name → ok:false with required-name error", async () => {
    createClientMock.mockResolvedValue(makeAuthClient(authUser));

    const res = await createWorkspace("   ");

    expect(res).toEqual({
      ok: false,
      error: "Workspace name is required.",
    });
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("success → creates org + org_owner person, switches active org, returns ok+slug+orgId", async () => {
    createClientMock.mockResolvedValue(makeAuthClient(authUser));
    const captured = emptyCaptured();
    createAdminClientMock.mockResolvedValue(
      makeAdmin(
        {
          organizations: [
            { data: null }, // findFreeOrgSlug: base slug is free
            { data: { id: "org-9", slug: "acme-space" } }, // org insert result
          ],
          people: [{ data: null }], // person insert awaited (no .select) → ok
        },
        captured,
      ),
    );

    const res = await createWorkspace("Acme Space");

    expect(res).toEqual({ ok: true, slug: "acme-space", orgId: "org-9" });

    // Org insert payload reflects the caller name.
    const orgInsert = captured.inserts.find((i) => i.table === "organizations");
    expect(orgInsert).toBeTruthy();
    expect(orgInsert!.payload.name).toBe("Acme Space");
    expect(orgInsert!.payload.plan).toBe("free");

    // Person provisioned as org_owner, bound to the new org + auth identity.
    const personInsert = captured.inserts.find((i) => i.table === "people");
    expect(personInsert).toBeTruthy();
    expect(personInsert!.payload.role).toBe("org_owner");
    expect(personInsert!.payload.org_id).toBe("org-9");
    expect(personInsert!.payload.auth_user_id).toBe("auth-1");
    expect(personInsert!.payload.email).toBe("jane@example.com");

    // No rollback delete happened.
    expect(captured.deletes).toHaveLength(0);

    // Switched into the new workspace.
    expect(setSelectedOrgIdMock).toHaveBeenCalledWith("org-9");
    expect(setSelectedOrgSlugMock).toHaveBeenCalledWith("acme-space");
    expect(revalidatePathMock).toHaveBeenCalled();
  });

  it("person insert fails → rolls back the freshly created org, returns ok:false", async () => {
    createClientMock.mockResolvedValue(makeAuthClient(authUser));
    const captured = emptyCaptured();
    createAdminClientMock.mockResolvedValue(
      makeAdmin(
        {
          organizations: [
            { data: null }, // slug free
            { data: { id: "org-9", slug: "acme-space" } }, // org created
          ],
          people: [{ data: null, error: { message: "boom" } }], // insert fails
        },
        captured,
      ),
    );

    const res = await createWorkspace("Acme Space");

    expect(res.ok).toBe(false);
    // The orphaned org was deleted.
    expect(captured.deletes).toEqual([{ table: "organizations" }]);
    // Active org never switched on the failure path.
    expect(setSelectedOrgIdMock).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// renameWorkspace
// ===========================================================================
describe("renameWorkspace", () => {
  it("non-owner → rejected, no update", async () => {
    getCurrentUserForOrgMock.mockResolvedValue({ role: "member" });
    const captured = emptyCaptured();
    createAdminClientMock.mockResolvedValue(makeAdmin({}, captured));

    const res = await renameWorkspace("org-1", "New Name");

    expect(res).toEqual({
      ok: false,
      error: "Only org owners can rename the workspace.",
    });
    expect(captured.updates).toHaveLength(0);
  });

  it("empty name → ok:false required-name error", async () => {
    getCurrentUserForOrgMock.mockResolvedValue({ role: "org_owner" });
    const captured = emptyCaptured();
    createAdminClientMock.mockResolvedValue(makeAdmin({}, captured));

    const res = await renameWorkspace("org-1", "   ");

    expect(res).toEqual({ ok: false, error: "Workspace name is required." });
    expect(captured.updates).toHaveLength(0);
  });

  it("owner → updates the org name, returns ok:true", async () => {
    getCurrentUserForOrgMock.mockResolvedValue({ role: "org_owner" });
    const captured = emptyCaptured();
    createAdminClientMock.mockResolvedValue(makeAdmin({}, captured));

    const res = await renameWorkspace("org-1", "Renamed Space");

    expect(res).toEqual({ ok: true });
    const update = captured.updates.find((u) => u.table === "organizations");
    expect(update).toBeTruthy();
    expect(update!.payload.name).toBe("Renamed Space");
    expect(revalidatePathMock).toHaveBeenCalled();
  });
});

// ===========================================================================
// deleteWorkspace
// ===========================================================================
describe("deleteWorkspace", () => {
  it("non-owner → rejected, no rpc", async () => {
    getCurrentUserForOrgMock.mockResolvedValue({ role: "member" });
    const admin = makeAdmin({}, emptyCaptured());
    createAdminClientMock.mockResolvedValue(admin);

    const res = await deleteWorkspace("org-1");

    expect(res).toEqual({
      ok: false,
      error: "Only org owners can delete the workspace.",
    });
    expect(admin.rpc).not.toHaveBeenCalled();
  });

  it("owner, a remaining org exists → deletes, re-points to remaining org's slug", async () => {
    getCurrentUserForOrgMock.mockResolvedValue({ role: "org_owner" });
    createClientMock.mockResolvedValue(makeAuthClient(authUser));
    // Same admin instance for deleteWorkspace AND getOrganizations.
    const admin = makeAdmin(
      {
        // getOrganizations: people lookup then organizations lookup.
        people: [{ data: [{ org_id: "org-keep" }] }],
        organizations: [
          { data: [{ id: "org-keep", slug: "keepers", is_active: true }] },
        ],
      },
      emptyCaptured(),
    );
    createAdminClientMock.mockResolvedValue(admin);

    const res = await deleteWorkspace("org-del");

    expect(res).toEqual({ ok: true, nextSlug: "keepers" });
    expect(admin.rpc).toHaveBeenCalledWith("delete_workspace_org", {
      p_org_id: "org-del",
    });
    expect(clearSelectedOrgIdMock).toHaveBeenCalled();
    expect(setSelectedOrgIdMock).toHaveBeenCalledWith("org-keep");
    expect(setSelectedOrgSlugMock).toHaveBeenCalledWith("keepers");
    expect(ensureSelfServeWorkspaceMock).not.toHaveBeenCalled();
  });

  it("owner, no remaining orgs → provisions a fresh personal workspace", async () => {
    getCurrentUserForOrgMock.mockResolvedValue({ role: "org_owner" });
    createClientMock.mockResolvedValue(makeAuthClient(authUser));
    ensureSelfServeWorkspaceMock.mockResolvedValue({ ok: true, slug: "fresh" });
    const admin = makeAdmin(
      {
        // getOrganizations: no remaining people rows → returns [].
        people: [{ data: [] }],
      },
      emptyCaptured(),
    );
    createAdminClientMock.mockResolvedValue(admin);

    const res = await deleteWorkspace("org-del");

    expect(res).toEqual({ ok: true, nextSlug: "fresh" });
    expect(admin.rpc).toHaveBeenCalledWith("delete_workspace_org", {
      p_org_id: "org-del",
    });
    expect(ensureSelfServeWorkspaceMock).toHaveBeenCalledTimes(1);
    // No re-point to an existing org since none remain.
    expect(setSelectedOrgIdMock).not.toHaveBeenCalled();
  });
});
