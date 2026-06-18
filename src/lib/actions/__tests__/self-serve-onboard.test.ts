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
vi.mock("@/lib/workspace/notify", () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
  sendWorkspaceAlert: vi.fn().mockResolvedValue(undefined),
}));

import {
  ensureSelfServeWorkspace,
  consumePendingTeamspaceInvites,
} from "../self-serve-onboard";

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
  upserts: { table: string; payload: Record<string, unknown> }[];
  deletes: { table: string }[];
}

function emptyCaptured(): Captured {
  return { inserts: [], updates: [], upserts: [], deletes: [] };
}

/**
 * Per-table chainable admin client.
 *
 * `responses[table]` is a queue: each terminal call (.maybeSingle()/.single())
 * shifts the next response, so a table can answer differently across calls
 * (e.g. organizations: availability probe → insert result). A non-array value
 * is reused for every call on that table.
 *
 * The chain itself is also thenable: chains that are awaited WITHOUT a terminal
 * call (e.g. the invite list query `...select(...).ilike(...).eq(...)` which
 * resolves to `{ data: rows, error }`) shift the next response too.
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
    for (const m of ["select", "eq", "ilike", "order", "limit"]) {
      chain[m] = () => chain;
    }
    chain.insert = (payload: Record<string, unknown>) => {
      captured.inserts.push({ table, payload });
      return chain;
    };
    chain.update = (payload: Record<string, unknown>) => {
      captured.updates.push({ table, payload });
      // update(...).eq(...) is awaited directly — make eq resolve.
      return {
        eq: async () => ({ data: null, error: null }),
      };
    };
    chain.upsert = (payload: Record<string, unknown>) => {
      captured.upserts.push({ table, payload });
      // upsert(...) is awaited directly.
      return Promise.resolve({ data: null, error: null });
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
    // Thenable: support `await admin.from(t).select().ilike().eq()`.
    chain.then = (resolve: (v: Resp) => unknown) => resolve(nextResp(table));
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
    const captured: Captured = emptyCaptured();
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
    const captured: Captured = emptyCaptured();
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
    const captured: Captured = emptyCaptured();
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

  describe("pending teamspace invite consumption", () => {
    it("pending invite (no existing person) → creates member person in inviter's org, joins teamspace, accepts invite, activates invited org, returns created:false WITHOUT provisioning a personal org", async () => {
      createClientMock.mockResolvedValue(makeAuthClient(authUser));
      const captured: Captured = emptyCaptured();
      createAdminClientMock.mockResolvedValue(
        makeAdmin(
          {
            // The invite list query is awaited directly (thenable).
            workspace_teamspace_invites: [
              {
                data: [
                  {
                    id: "invite-1",
                    org_id: "org-inviter",
                    teamspace_id: "ts-1",
                    invited_by: "person-inviter",
                  },
                ],
              },
            ],
            people: [
              { data: null }, // byAuth lookup → none
              { data: null }, // byEmail lookup → none
              { data: { id: "person-new" } }, // insert member person → created row
            ],
            organizations: [
              // final slug lookup for the invited org
              { data: { slug: "inviter-org" } },
            ],
          },
          captured,
        ),
      );

      const res = await ensureSelfServeWorkspace();

      expect(res).toEqual({
        ok: true,
        orgId: "org-inviter",
        slug: "inviter-org",
        created: false,
      });

      // A member person row was created in the INVITER's org.
      const personInsert = captured.inserts.find((i) => i.table === "people");
      expect(personInsert).toBeTruthy();
      expect(personInsert!.payload.org_id).toBe("org-inviter");
      expect(personInsert!.payload.role).toBe("member");
      expect(personInsert!.payload.auth_user_id).toBe("auth-1");
      expect(personInsert!.payload.email).toBe("jane@example.com");

      // It joined the teamspace.
      const memberUpsert = captured.upserts.find(
        (u) => u.table === "workspace_teamspace_members",
      );
      expect(memberUpsert).toBeTruthy();
      expect(memberUpsert!.payload.teamspace_id).toBe("ts-1");
      expect(memberUpsert!.payload.person_id).toBe("person-new");
      expect(memberUpsert!.payload.added_by).toBe("person-inviter");

      // The invite was marked accepted.
      const inviteUpdate = captured.updates.find(
        (u) => u.table === "workspace_teamspace_invites",
      );
      expect(inviteUpdate).toBeTruthy();
      expect(inviteUpdate!.payload.status).toBe("accepted");
      expect(inviteUpdate!.payload.accepted_at).toBeTruthy();

      // CRITICAL: no personal org was provisioned.
      const orgInsert = captured.inserts.find(
        (i) => i.table === "organizations",
      );
      expect(orgInsert).toBeUndefined();

      // Active org pointed at the invited org.
      expect(setSelectedOrgIdMock).toHaveBeenCalledWith("org-inviter");
      expect(setSelectedOrgSlugMock).toHaveBeenCalledWith("inviter-org");
    });

    it("pending invite where the person already exists in the inviter's org → reuses it (no person insert), still joins + accepts + activates invited org", async () => {
      createClientMock.mockResolvedValue(makeAuthClient(authUser));
      const captured: Captured = emptyCaptured();
      createAdminClientMock.mockResolvedValue(
        makeAdmin(
          {
            workspace_teamspace_invites: [
              {
                data: [
                  {
                    id: "invite-1",
                    org_id: "org-inviter",
                    teamspace_id: "ts-1",
                    invited_by: null,
                  },
                ],
              },
            ],
            people: [
              { data: { id: "person-existing" } }, // byAuth lookup → found
            ],
            organizations: [{ data: { slug: "inviter-org" } }],
          },
          captured,
        ),
      );

      const res = await ensureSelfServeWorkspace();

      expect(res).toEqual({
        ok: true,
        orgId: "org-inviter",
        slug: "inviter-org",
        created: false,
      });

      // No person insert (reused existing) and no org insert.
      expect(captured.inserts).toHaveLength(0);

      const memberUpsert = captured.upserts.find(
        (u) => u.table === "workspace_teamspace_members",
      );
      expect(memberUpsert!.payload.person_id).toBe("person-existing");
      expect(memberUpsert!.payload.added_by).toBeNull();

      expect(setSelectedOrgIdMock).toHaveBeenCalledWith("org-inviter");
    });

    it("invite query errors with table-missing (42P01) → does NOT throw, falls through to personal-org provisioning", async () => {
      createClientMock.mockResolvedValue(makeAuthClient(authUser));
      const captured: Captured = emptyCaptured();
      createAdminClientMock.mockResolvedValue(
        makeAdmin(
          {
            // invErr present → invite block is skipped.
            workspace_teamspace_invites: [
              { data: null, error: { code: "42P01", message: "missing table" } },
            ],
            people: [
              { data: null }, // idempotency probe: no existing person
              { data: { id: "person-1" } }, // insert person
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

      // Fell through to normal personal-org provisioning.
      expect(res).toEqual({
        ok: true,
        orgId: "org-1",
        slug: "jane",
        created: true,
      });
      // No invite-side writes occurred.
      expect(captured.upserts).toHaveLength(0);
      const orgInsert = captured.inserts.find(
        (i) => i.table === "organizations",
      );
      expect(orgInsert).toBeTruthy();
    });

    it("invite query throws → caught, does NOT propagate, falls through to provisioning", async () => {
      createClientMock.mockResolvedValue(makeAuthClient(authUser));
      const captured: Captured = emptyCaptured();

      // Build an admin whose invites query throws on await, but everything
      // else behaves normally.
      const baseAdmin = makeAdmin(
        {
          people: [
            { data: null },
            { data: { id: "person-1" } },
          ],
          organizations: [
            { data: null },
            { data: { id: "org-1", slug: "jane" } },
          ],
        },
        captured,
      );
      const originalFrom = baseAdmin.from;
      const throwingAdmin = {
        from: (t: string) => {
          if (t === "workspace_teamspace_invites") {
            const chain: Record<string, unknown> = {};
            for (const m of ["select", "eq", "ilike"]) {
              chain[m] = () => chain;
            }
            chain.then = () => {
              throw new Error("unexpected boom");
            };
            return chain;
          }
          return originalFrom(t);
        },
      };
      createAdminClientMock.mockResolvedValue(throwingAdmin);
      vi.spyOn(console, "warn").mockImplementation(() => {});

      const res = await ensureSelfServeWorkspace();

      expect(res).toEqual({
        ok: true,
        orgId: "org-1",
        slug: "jane",
        created: true,
      });
    });
  });
});

// ===========================================================================
// consumePendingTeamspaceInvites (exported, called directly here as well as
// indirectly via ensureSelfServeWorkspace above).
// ===========================================================================
describe("consumePendingTeamspaceInvites", () => {
  it("no authenticated user → consumed:false, never touches admin", async () => {
    createClientMock.mockResolvedValue(makeAuthClient(null));

    const res = await consumePendingTeamspaceInvites();

    expect(res).toEqual({ consumed: false });
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("no pending invites → consumed:false, no writes", async () => {
    createClientMock.mockResolvedValue(makeAuthClient(authUser));
    const captured: Captured = emptyCaptured();
    createAdminClientMock.mockResolvedValue(
      makeAdmin(
        {
          // Invite list query resolves to an empty array.
          workspace_teamspace_invites: [{ data: [] }],
        },
        captured,
      ),
    );

    const res = await consumePendingTeamspaceInvites();

    expect(res).toEqual({ consumed: false });
    expect(captured.inserts).toHaveLength(0);
    expect(captured.upserts).toHaveLength(0);
    expect(captured.updates).toHaveLength(0);
    expect(setSelectedOrgIdMock).not.toHaveBeenCalled();
  });

  it("pending invite + caller has a person row only in a DIFFERENT (personal) org → creates a person in the INVITE's org, joins teamspace, accepts invite, returns consumed:true with orgId+slug", async () => {
    createClientMock.mockResolvedValue(makeAuthClient(authUser));
    const captured: Captured = emptyCaptured();
    createAdminClientMock.mockResolvedValue(
      makeAdmin(
        {
          workspace_teamspace_invites: [
            {
              data: [
                {
                  id: "invite-1",
                  org_id: "org-inviter",
                  teamspace_id: "ts-1",
                  invited_by: "person-inviter",
                },
              ],
            },
          ],
          // The user's existing person row lives in a different (personal) org,
          // so neither the (org_id=org-inviter, auth_user_id) nor the
          // (org_id=org-inviter, email) lookup finds anything → a NEW person
          // row is created in the invite's org.
          people: [
            { data: null }, // byAuth in org-inviter → none
            { data: null }, // byEmail in org-inviter → none
            { data: { id: "person-new" } }, // insert member person → created row
          ],
          organizations: [{ data: { slug: "inviter-org" } }],
        },
        captured,
      ),
    );

    const res = await consumePendingTeamspaceInvites();

    expect(res).toEqual({
      consumed: true,
      orgId: "org-inviter",
      slug: "inviter-org",
    });

    // A member person row was created in the inviter's org.
    const personInsert = captured.inserts.find((i) => i.table === "people");
    expect(personInsert).toBeTruthy();
    expect(personInsert!.payload.org_id).toBe("org-inviter");
    expect(personInsert!.payload.role).toBe("member");
    expect(personInsert!.payload.auth_user_id).toBe("auth-1");
    expect(personInsert!.payload.email).toBe("jane@example.com");

    // The teamspace membership upsert happened, wired to the new person.
    const memberUpsert = captured.upserts.find(
      (u) => u.table === "workspace_teamspace_members",
    );
    expect(memberUpsert).toBeTruthy();
    expect(memberUpsert!.payload.teamspace_id).toBe("ts-1");
    expect(memberUpsert!.payload.person_id).toBe("person-new");
    expect(memberUpsert!.payload.added_by).toBe("person-inviter");

    // The invite was marked accepted.
    const inviteUpdate = captured.updates.find(
      (u) => u.table === "workspace_teamspace_invites",
    );
    expect(inviteUpdate).toBeTruthy();
    expect(inviteUpdate!.payload.status).toBe("accepted");
    expect(inviteUpdate!.payload.accepted_at).toBeTruthy();

    // Invited org was activated.
    expect(setSelectedOrgIdMock).toHaveBeenCalledWith("org-inviter");
    expect(setSelectedOrgSlugMock).toHaveBeenCalledWith("inviter-org");
  });

  it("workspace (org-level) invite with NULL teamspace_id → creates member person + accepts, but does NOT upsert a teamspace membership", async () => {
    createClientMock.mockResolvedValue(makeAuthClient(authUser));
    const captured: Captured = emptyCaptured();
    createAdminClientMock.mockResolvedValue(
      makeAdmin(
        {
          workspace_teamspace_invites: [
            {
              data: [
                {
                  id: "invite-ws",
                  org_id: "org-inviter",
                  teamspace_id: null, // ← workspace-level invite
                  invited_by: "person-inviter",
                },
              ],
            },
          ],
          people: [
            { data: null }, // byAuth → none
            { data: null }, // byEmail → none
            { data: { id: "person-new" } }, // insert member person
          ],
          organizations: [{ data: { slug: "inviter-org" } }],
        },
        captured,
      ),
    );

    const res = await consumePendingTeamspaceInvites();

    expect(res).toEqual({
      consumed: true,
      orgId: "org-inviter",
      slug: "inviter-org",
    });

    // Member person created in the inviter's org…
    const personInsert = captured.inserts.find((i) => i.table === "people");
    expect(personInsert!.payload.org_id).toBe("org-inviter");
    expect(personInsert!.payload.role).toBe("member");

    // …but NO teamspace membership upsert (org-level grant only).
    const memberUpsert = captured.upserts.find(
      (u) => u.table === "workspace_teamspace_members",
    );
    expect(memberUpsert).toBeUndefined();

    // Invite still marked accepted + org activated.
    const inviteUpdate = captured.updates.find(
      (u) => u.table === "workspace_teamspace_invites",
    );
    expect(inviteUpdate!.payload.status).toBe("accepted");
    expect(setSelectedOrgIdMock).toHaveBeenCalledWith("org-inviter");
  });

  it("invites query returns an error (table missing) → consumed:false, no throw, no writes", async () => {
    createClientMock.mockResolvedValue(makeAuthClient(authUser));
    const captured: Captured = emptyCaptured();
    createAdminClientMock.mockResolvedValue(
      makeAdmin(
        {
          workspace_teamspace_invites: [
            { data: null, error: { code: "42P01", message: "missing table" } },
          ],
        },
        captured,
      ),
    );

    const res = await consumePendingTeamspaceInvites();

    expect(res).toEqual({ consumed: false });
    expect(captured.inserts).toHaveLength(0);
    expect(captured.upserts).toHaveLength(0);
    expect(captured.updates).toHaveLength(0);
  });

  it("invites query throws → caught, consumed:false, no throw", async () => {
    createClientMock.mockResolvedValue(makeAuthClient(authUser));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const throwingAdmin = {
      from: (t: string) => {
        const chain: Record<string, unknown> = {};
        for (const m of ["select", "eq", "ilike"]) {
          chain[m] = () => chain;
        }
        if (t === "workspace_teamspace_invites") {
          chain.then = () => {
            throw new Error("unexpected boom");
          };
        }
        return chain;
      },
    };
    createAdminClientMock.mockResolvedValue(throwingAdmin);

    const res = await consumePendingTeamspaceInvites();

    expect(res).toEqual({ consumed: false });
  });
});
