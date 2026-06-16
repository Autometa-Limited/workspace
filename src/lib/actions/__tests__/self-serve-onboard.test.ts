import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  createClientMock,
  createAdminClientMock,
  setSelectedOrgIdMock,
  setSelectedOrgSlugMock,
} = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  createAdminClientMock: vi.fn(),
  setSelectedOrgIdMock: vi.fn(),
  setSelectedOrgSlugMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
  createAdminClient: createAdminClientMock,
}));
vi.mock("@/lib/stores/org-store", () => ({
  setSelectedOrgId: setSelectedOrgIdMock,
  setSelectedOrgSlug: setSelectedOrgSlugMock,
}));

import { ensureSelfServeWorkspace } from "../self-serve-onboard";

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
  deletes: { table: string }[];
}

/**
 * Per-table chainable admin client.
 *
 * `responses[table]` is a queue: each terminal call (.maybeSingle()/.single())
 * shifts the next response, so a table can answer differently across calls
 * (e.g. organizations: availability probe → insert result). A non-array value
 * is reused for every call on that table.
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
    for (const m of ["select", "eq", "order", "limit"]) {
      chain[m] = () => chain;
    }
    chain.insert = (payload: Record<string, unknown>) => {
      captured.inserts.push({ table, payload });
      return chain;
    };
    chain.delete = () => {
      captured.deletes.push({ table });
      // delete().eq(...) is awaited directly — make eq resolve.
      return {
        eq: async () => ({ data: null, error: null }),
      };
    };
    chain.single = async () => nextResp(table);
    chain.maybeSingle = async () => nextResp(table);
    return chain;
  }

  return { from: (t: string) => builder(t) };
}

const authUser = {
  id: "auth-1",
  email: "jane@example.com",
  user_metadata: { full_name: "Jane Doe" },
};

beforeEach(() => {
  createClientMock.mockReset();
  createAdminClientMock.mockReset();
  setSelectedOrgIdMock.mockReset();
  setSelectedOrgSlugMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("ensureSelfServeWorkspace", () => {
  it("returns ok:false when there is no authenticated user", async () => {
    createClientMock.mockResolvedValue(makeAuthClient(null));

    const res = await ensureSelfServeWorkspace();

    expect(res).toEqual({ ok: false });
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("brand-new user → provisions org + person (role=org_owner), returns created:true", async () => {
    createClientMock.mockResolvedValue(makeAuthClient(authUser));
    const captured: Captured = { inserts: [], deletes: [] };
    createAdminClientMock.mockResolvedValue(
      makeAdmin(
        {
          // 1) idempotency probe: no existing person
          people: [
            { data: null }, // existing? → none
            { data: { id: "person-1" } }, // insert person → returned row
          ],
          organizations: [
            { data: null }, // findAvailableSlug: base slug is free
            { data: { id: "org-1", slug: "jane" } }, // org insert result
          ],
        },
        captured,
      ),
    );

    const res = await ensureSelfServeWorkspace();

    expect(res).toEqual({
      ok: true,
      orgId: "org-1",
      slug: "jane",
      created: true,
    });

    // It provisioned exactly one org and one person.
    const orgInsert = captured.inserts.find((i) => i.table === "organizations");
    const personInsert = captured.inserts.find((i) => i.table === "people");
    expect(orgInsert).toBeTruthy();
    expect(personInsert).toBeTruthy();

    // Person is provisioned as the org_owner, bound to the auth identity + new org.
    expect(personInsert!.payload.role).toBe("org_owner");
    expect(personInsert!.payload.auth_user_id).toBe("auth-1");
    expect(personInsert!.payload.org_id).toBe("org-1");
    expect(personInsert!.payload.email).toBe("jane@example.com");
    expect(personInsert!.payload.name).toBe("Jane Doe");
    expect(personInsert!.payload.is_active).toBe(true);

    // Org name derives from the display name.
    expect(orgInsert!.payload.name).toBe("Jane Doe's Workspace");
    expect(orgInsert!.payload.plan).toBe("free");

    // No rollback delete happened.
    expect(captured.deletes).toHaveLength(0);

    // Active-org cookie pointed at the new org.
    expect(setSelectedOrgIdMock).toHaveBeenCalledWith("org-1");
    expect(setSelectedOrgSlugMock).toHaveBeenCalledWith("jane");
  });

  it("returning user (person already exists) → does NOT double-provision, returns created:false", async () => {
    createClientMock.mockResolvedValue(makeAuthClient(authUser));
    const captured: Captured = { inserts: [], deletes: [] };
    createAdminClientMock.mockResolvedValue(
      makeAdmin(
        {
          people: {
            data: {
              id: "person-9",
              org_id: "org-existing",
              organizations: { slug: "acme" },
            },
          },
        },
        captured,
      ),
    );

    const res = await ensureSelfServeWorkspace();

    expect(res).toEqual({
      ok: true,
      orgId: "org-existing",
      created: false,
    });

    // Nothing was inserted — no org, no person.
    expect(captured.inserts).toHaveLength(0);

    // It just activated the existing org.
    expect(setSelectedOrgIdMock).toHaveBeenCalledWith("org-existing");
    expect(setSelectedOrgSlugMock).toHaveBeenCalledWith("acme");
  });

  it("person insert fails → rolls back the freshly created org and returns ok:false", async () => {
    createClientMock.mockResolvedValue(makeAuthClient(authUser));
    const captured: Captured = { inserts: [], deletes: [] };
    createAdminClientMock.mockResolvedValue(
      makeAdmin(
        {
          people: [
            { data: null }, // no existing person
            { data: null, error: { message: "boom" } }, // person insert fails
          ],
          organizations: [
            { data: null }, // slug free
            { data: { id: "org-1", slug: "jane" } }, // org created
          ],
        },
        captured,
      ),
    );

    const res = await ensureSelfServeWorkspace();

    expect(res).toEqual({ ok: false });
    // The orphaned org must be deleted.
    expect(captured.deletes).toEqual([{ table: "organizations" }]);
    // Cookie never set on the failed path.
    expect(setSelectedOrgIdMock).not.toHaveBeenCalled();
  });
});
