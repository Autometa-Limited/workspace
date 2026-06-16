import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  getCurrentUserMock,
  getOrganizationBySlugMock,
  createAdminClientMock,
} = vi.hoisted(() => ({
  getCurrentUserMock: vi.fn(),
  getOrganizationBySlugMock: vi.fn(),
  createAdminClientMock: vi.fn(),
}));

// active-org.ts is a server-only module; that import is a build-time guard
// with no runtime behaviour, so stub it out for the test environment.
vi.mock("server-only", () => ({}));

vi.mock("@/lib/actions/user", () => ({
  getCurrentUser: getCurrentUserMock,
}));
vi.mock("@/lib/actions/organizations", () => ({
  getOrganizationBySlug: getOrganizationBySlugMock,
}));
// active-org.ts pulls createAdminClient from @/lib/supabase/admin (sync).
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: createAdminClientMock,
}));

import { resolveWorkspaceOrg } from "../active-org";

// Minimal chainable Supabase mock returning one .single() response.
function makeSupabase(single: { data: unknown; error?: unknown }) {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq"]) {
    chain[m] = () => chain;
  }
  chain.single = async () => single;
  return { from: () => chain };
}

beforeEach(() => {
  getCurrentUserMock.mockReset();
  getOrganizationBySlugMock.mockReset();
  createAdminClientMock.mockReset();
});

describe("resolveWorkspaceOrg", () => {
  it("signed-in user → returns that user's own org (scoped by user.org_id)", async () => {
    const user = { id: "p1", org_id: "o1", role: "org_owner" };
    const org = {
      id: "o1",
      name: "Acme",
      slug: "acme",
      logo_url: null,
      is_active: true,
      settings: {},
    };
    getCurrentUserMock.mockResolvedValue(user);
    createAdminClientMock.mockReturnValue(makeSupabase({ data: org }));

    const result = await resolveWorkspaceOrg();

    // The admin client is queried with the user's org_id, never the slug fallback.
    expect(createAdminClientMock).toHaveBeenCalled();
    expect(getOrganizationBySlugMock).not.toHaveBeenCalled();
    expect(result).toEqual({
      id: "o1",
      slug: "acme",
      name: "Acme",
      org,
      user,
    });
  });

  it("no resolvable user → falls back to the staging / QA Tester org with a null user", async () => {
    const staging = {
      id: "stg",
      name: "QA Tester",
      slug: "staging",
      logo_url: null,
      is_active: true,
      settings: {},
    };
    getCurrentUserMock.mockResolvedValue(null);
    getOrganizationBySlugMock.mockResolvedValue(staging);

    const result = await resolveWorkspaceOrg();

    // No user → it must not touch the admin client; it resolves via the slug.
    expect(createAdminClientMock).not.toHaveBeenCalled();
    expect(getOrganizationBySlugMock).toHaveBeenCalledWith("staging");
    expect(result).toEqual({
      id: "stg",
      slug: "staging",
      name: "QA Tester",
      org: staging,
      user: null,
    });
  });

  it("user has org_id but the org row is missing → falls back to staging, keeping the user", async () => {
    const user = { id: "p1", org_id: "ghost", role: "member" };
    const staging = {
      id: "stg",
      name: "QA Tester",
      slug: "staging",
      logo_url: null,
      is_active: true,
      settings: {},
    };
    getCurrentUserMock.mockResolvedValue(user);
    createAdminClientMock.mockReturnValue(makeSupabase({ data: null }));
    getOrganizationBySlugMock.mockResolvedValue(staging);

    const result = await resolveWorkspaceOrg();

    expect(getOrganizationBySlugMock).toHaveBeenCalledWith("staging");
    // Fallback still surfaces the resolved (but org-less) user, not null.
    expect(result.id).toBe("stg");
    expect(result.user).toBe(user);
  });

  it("throws when there is neither a user org nor a staging org", async () => {
    getCurrentUserMock.mockResolvedValue(null);
    getOrganizationBySlugMock.mockResolvedValue(null);

    await expect(resolveWorkspaceOrg()).rejects.toThrow(/staging/i);
  });
});
