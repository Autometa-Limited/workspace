import { describe, it, expect, vi, beforeEach } from "vitest";

const { createAdminClientMock, getCurrentUserMock, revalidatePathMock } =
  vi.hoisted(() => ({
    createAdminClientMock: vi.fn(),
    getCurrentUserMock: vi.fn(),
    revalidatePathMock: vi.fn(),
  }));

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: createAdminClientMock,
}));
vi.mock("@/lib/data/common", () => ({
  getCurrentUser: getCurrentUserMock,
}));
vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

import { validateApiKey, createApiKey } from "../api-keys";

// Chainable Supabase mock: one response per table. Optionally records insert
// payloads into `captured` so tests can assert what was written.
type Resp = { data: unknown; error?: unknown };
function makeSupabase(
  byTable: Record<string, Resp>,
  captured?: { table: string; payload: Record<string, unknown> }[],
) {
  function builder(table: string) {
    const resp: Resp = byTable[table] ?? { data: null };
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "order", "limit", "update", "delete"]) {
      chain[m] = () => chain;
    }
    chain.insert = (payload: Record<string, unknown>) => {
      captured?.push({ table, payload });
      return chain;
    };
    chain.single = async () => resp;
    chain.maybeSingle = async () => resp;
    chain.then = (resolve: (v: Resp) => unknown) => resolve(resp);
    return chain;
  }
  return { from: (t: string) => builder(t) };
}

// Days between an ISO timestamp and now.
function daysFromNow(iso: string): number {
  return (new Date(iso).getTime() - Date.now()) / (24 * 60 * 60 * 1000);
}

describe("validateApiKey", () => {
  beforeEach(() => {
    createAdminClientMock.mockReset();
    getCurrentUserMock.mockReset();
    revalidatePathMock.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("rejects a key without the amk_ prefix without touching the DB", async () => {
    const res = await validateApiKey("nope_123");
    expect(res).toEqual({ valid: false, error: "Invalid API key format" });
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("validates an ORG token → kind 'org' with resolved org/person/role/teams", async () => {
    createAdminClientMock.mockResolvedValue(
      makeSupabase({
        api_keys: {
          data: {
            id: "k1",
            person_id: "p1",
            org_id: "o1",
            is_personal: false,
            auth_user_id: null,
            expires_at: null,
          },
        },
        people: { data: { id: "p1", role: "org_owner", is_active: true } },
        person_teams: { data: [{ team_id: "t1" }] },
      }),
    );
    const res = await validateApiKey("amk_orgkey");
    expect(res).toEqual({
      valid: true,
      kind: "org",
      apiKeyId: "k1",
      personId: "p1",
      orgId: "o1",
      role: "org_owner",
      teamIds: ["t1"],
    });
  });

  it("validates a PERSONAL token → kind 'personal' with only the auth identity", async () => {
    createAdminClientMock.mockResolvedValue(
      makeSupabase({
        api_keys: {
          data: {
            id: "k2",
            person_id: null,
            org_id: null,
            is_personal: true,
            auth_user_id: "auth-9",
            expires_at: null,
          },
        },
        // anyMembership probe — at least one active person record exists
        people: { data: { id: "p1" } },
      }),
    );
    const res = await validateApiKey("amk_personalkey");
    expect(res).toEqual({
      valid: true,
      kind: "personal",
      apiKeyId: "k2",
      authUserId: "auth-9",
      scopeLevel: "read_write",
      scopedOrgIds: null,
    });
  });

  it("surfaces a personal token's scope (read_only + org allowlist)", async () => {
    createAdminClientMock.mockResolvedValue(
      makeSupabase({
        api_keys: {
          data: {
            id: "k3",
            person_id: null,
            org_id: null,
            is_personal: true,
            auth_user_id: "auth-9",
            expires_at: null,
            scope_level: "read_only",
            scoped_org_ids: ["o1", "o2"],
          },
        },
        people: { data: { id: "p1" } },
      }),
    );
    const res = await validateApiKey("amk_scoped");
    expect(res.scopeLevel).toBe("read_only");
    expect(res.scopedOrgIds).toEqual(["o1", "o2"]);
  });

  it("rejects a personal token whose identity has NO active membership", async () => {
    createAdminClientMock.mockResolvedValue(
      makeSupabase({
        api_keys: {
          data: {
            id: "k2",
            person_id: null,
            org_id: null,
            is_personal: true,
            auth_user_id: "auth-9",
            expires_at: null,
          },
        },
        people: { data: null },
      }),
    );
    const res = await validateApiKey("amk_orphan");
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/no active org membership/i);
  });

  it("rejects a malformed personal token missing its auth identity", async () => {
    createAdminClientMock.mockResolvedValue(
      makeSupabase({
        api_keys: {
          data: {
            id: "k2",
            person_id: null,
            org_id: null,
            is_personal: true,
            auth_user_id: null,
            expires_at: null,
          },
        },
      }),
    );
    const res = await validateApiKey("amk_bad");
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/malformed personal token/i);
  });

  it("rejects an expired key", async () => {
    createAdminClientMock.mockResolvedValue(
      makeSupabase({
        api_keys: {
          data: {
            id: "k1",
            person_id: "p1",
            org_id: "o1",
            is_personal: false,
            auth_user_id: null,
            expires_at: "2000-01-01T00:00:00Z",
          },
        },
      }),
    );
    const res = await validateApiKey("amk_old");
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/expired/i);
  });

  it("rejects when the key isn't found", async () => {
    createAdminClientMock.mockResolvedValue(
      makeSupabase({ api_keys: { data: null } }),
    );
    const res = await validateApiKey("amk_ghost");
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/invalid or expired/i);
  });

  it("rejects an org token whose person is inactive", async () => {
    createAdminClientMock.mockResolvedValue(
      makeSupabase({
        api_keys: {
          data: {
            id: "k1",
            person_id: "p1",
            org_id: "o1",
            is_personal: false,
            auth_user_id: null,
            expires_at: null,
          },
        },
        people: { data: { id: "p1", role: "member", is_active: false } },
      }),
    );
    const res = await validateApiKey("amk_inactive");
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/inactive/i);
  });
});

describe("createApiKey", () => {
  beforeEach(() => {
    createAdminClientMock.mockReset();
    getCurrentUserMock.mockReset();
    revalidatePathMock.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("creates a personal token bound to the caller's auth identity", async () => {
    getCurrentUserMock.mockResolvedValue({ id: "p1", org_id: "o1" });
    createAdminClientMock.mockResolvedValue(
      makeSupabase({
        people: { data: { auth_user_id: "auth-9" } },
        api_keys: { data: { id: "new-key" } },
      }),
    );
    const res = await createApiKey("Personal", true);
    expect(res.success).toBe(true);
    expect(res.key).toMatch(/^amk_/);
    expect(res.keyId).toBe("new-key");
  });

  it("refuses a personal token when the account has no auth identity", async () => {
    getCurrentUserMock.mockResolvedValue({ id: "p1", org_id: "o1" });
    createAdminClientMock.mockResolvedValue(
      makeSupabase({ people: { data: { auth_user_id: null } } }),
    );
    const res = await createApiKey("Personal", true);
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/isn't linked to an auth identity/i);
  });

  it("creates a legacy org token (default) bound to the caller's org", async () => {
    getCurrentUserMock.mockResolvedValue({ id: "p1", org_id: "o1" });
    createAdminClientMock.mockResolvedValue(
      makeSupabase({ api_keys: { data: { id: "org-key" } } }),
    );
    const res = await createApiKey();
    expect(res.success).toBe(true);
    expect(res.keyId).toBe("org-key");
  });

  it("a personal token ALWAYS expires — defaults to 90 days when none given", async () => {
    getCurrentUserMock.mockResolvedValue({ id: "p1", org_id: "o1" });
    const captured: { table: string; payload: Record<string, unknown> }[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase(
        {
          people: { data: { auth_user_id: "auth-9" } },
          api_keys: { data: { id: "new-key" } },
        },
        captured,
      ),
    );
    await createApiKey("Personal", true); // no expiresInDays
    const insert = captured.find((c) => c.table === "api_keys");
    expect(insert?.payload.expires_at).toBeTruthy();
    expect(daysFromNow(insert!.payload.expires_at as string)).toBeGreaterThan(
      89,
    );
    expect(daysFromNow(insert!.payload.expires_at as string)).toBeLessThan(91);
  });

  it("honours an explicit personal-token expiry (30 days)", async () => {
    getCurrentUserMock.mockResolvedValue({ id: "p1", org_id: "o1" });
    const captured: { table: string; payload: Record<string, unknown> }[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase(
        {
          people: { data: { auth_user_id: "auth-9" } },
          api_keys: { data: { id: "new-key" } },
        },
        captured,
      ),
    );
    await createApiKey("Personal", true, 30);
    const insert = captured.find((c) => c.table === "api_keys");
    const days = daysFromNow(insert!.payload.expires_at as string);
    expect(days).toBeGreaterThan(29);
    expect(days).toBeLessThan(31);
  });

  it("caps a personal-token expiry at 365 days", async () => {
    getCurrentUserMock.mockResolvedValue({ id: "p1", org_id: "o1" });
    const captured: { table: string; payload: Record<string, unknown> }[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase(
        {
          people: { data: { auth_user_id: "auth-9" } },
          api_keys: { data: { id: "new-key" } },
        },
        captured,
      ),
    );
    await createApiKey("Personal", true, 99999);
    const insert = captured.find((c) => c.table === "api_keys");
    const days = daysFromNow(insert!.payload.expires_at as string);
    expect(days).toBeLessThanOrEqual(365);
    expect(days).toBeGreaterThan(364);
  });

  it("writes scope (read_only + org allowlist) onto a personal token", async () => {
    getCurrentUserMock.mockResolvedValue({ id: "p1", org_id: "o1" });
    const captured: { table: string; payload: Record<string, unknown> }[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase(
        {
          people: { data: { auth_user_id: "auth-9" } },
          api_keys: { data: { id: "new-key" } },
        },
        captured,
      ),
    );
    await createApiKey("Personal", true, 90, {
      scopeLevel: "read_only",
      scopedOrgIds: ["o1", "o2"],
    });
    const insert = captured.find((c) => c.table === "api_keys");
    expect(insert?.payload.scope_level).toBe("read_only");
    expect(insert?.payload.scoped_org_ids).toEqual(["o1", "o2"]);
  });

  it("defaults a personal token to read_write + all orgs (null) when no scope given", async () => {
    getCurrentUserMock.mockResolvedValue({ id: "p1", org_id: "o1" });
    const captured: { table: string; payload: Record<string, unknown> }[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase(
        {
          people: { data: { auth_user_id: "auth-9" } },
          api_keys: { data: { id: "new-key" } },
        },
        captured,
      ),
    );
    await createApiKey("Personal", true);
    const insert = captured.find((c) => c.table === "api_keys");
    expect(insert?.payload.scope_level).toBe("read_write");
    expect(insert?.payload.scoped_org_ids).toBeNull();
  });

  it("treats an empty org allowlist as 'all orgs' (null)", async () => {
    getCurrentUserMock.mockResolvedValue({ id: "p1", org_id: "o1" });
    const captured: { table: string; payload: Record<string, unknown> }[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase(
        {
          people: { data: { auth_user_id: "auth-9" } },
          api_keys: { data: { id: "new-key" } },
        },
        captured,
      ),
    );
    await createApiKey("Personal", true, 90, {
      scopeLevel: "read_write",
      scopedOrgIds: [],
    });
    const insert = captured.find((c) => c.table === "api_keys");
    expect(insert?.payload.scoped_org_ids).toBeNull();
  });

  it("a legacy org token may be non-expiring (null) for backward compat", async () => {
    getCurrentUserMock.mockResolvedValue({ id: "p1", org_id: "o1" });
    const captured: { table: string; payload: Record<string, unknown> }[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase({ api_keys: { data: { id: "org-key" } } }, captured),
    );
    await createApiKey("Default", false); // org token, no expiry
    const insert = captured.find((c) => c.table === "api_keys");
    expect(insert?.payload.expires_at).toBeNull();
  });
});
