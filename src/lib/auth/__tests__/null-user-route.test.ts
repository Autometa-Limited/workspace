import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
  authUser: null as { id: string; email: string } | null,
  matches: [] as { id: string; auth_user_id: string | null }[],
  updates: [] as string[],
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: h.authUser } }) },
  })),
  createAdminClient: vi.fn(async () => ({
    from: () => ({
      select: () => ({
        ilike: () => ({
          eq: () => Promise.resolve({ data: h.matches }),
        }),
      }),
      update: () => ({
        eq: (_c: string, id: string) => {
          h.updates.push(id);
          return Promise.resolve({ error: null });
        },
      }),
    }),
  })),
}));

import { resolveNullUserDestination } from "@/lib/auth/null-user-route";

beforeEach(() => {
  h.authUser = null;
  h.matches = [];
  h.updates = [];
});

describe("resolveNullUserDestination", () => {
  it("→ /onboarding when there's no session/email", async () => {
    h.authUser = null;
    expect(await resolveNullUserDestination()).toBe("/onboarding");
  });

  it("→ /onboarding when no people row matches the email (new user)", async () => {
    h.authUser = { id: "u1", email: "new@autometa.dev" };
    h.matches = [];
    expect(await resolveNullUserDestination()).toBe("/onboarding");
  });

  it("→ /syncing and heals unlinked rows when matches exist", async () => {
    h.authUser = { id: "u1", email: "x@autometa.dev" };
    h.matches = [
      { id: "p1", auth_user_id: null }, // needs heal
      { id: "p2", auth_user_id: "u1" }, // already linked, skip
    ];
    expect(await resolveNullUserDestination()).toBe("/syncing");
    expect(h.updates).toEqual(["p1"]); // only the unlinked one updated
  });
});
