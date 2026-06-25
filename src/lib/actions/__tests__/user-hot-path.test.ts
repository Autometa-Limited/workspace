import { describe, it, expect, vi, beforeEach } from "vitest";

// HOT PATH: getCurrentUser runs on every request across a cross-region DB hop.
// It now embeds person_teams in the people row instead of issuing a second
// query, so these tests pin BOTH the correctness (active team ids, left teams
// excluded) AND the perf guarantee (no separate person_teams round-trip).

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/stores/org-store", () => ({ getSelectedOrgId: vi.fn() }));

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSelectedOrgId } from "@/lib/stores/org-store";
import { getCurrentUser } from "@/lib/actions/user";

const AUTH_USER = { id: "auth-1", email: "maryam@autometa.dev" };

// Records every from(<table>) so we can assert person_teams is never queried.
function makeAdmin(personRow: unknown, tables: string[]) {
  return {
    from: (table: string) => {
      tables.push(table);
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order", "limit", "ilike", "is"]) {
        chain[m] = () => chain;
      }
      chain.single = async () => ({ data: personRow, error: null });
      chain.maybeSingle = async () => ({ data: personRow, error: null });
      chain.then = (r: (v: { data: unknown }) => unknown) =>
        r({ data: personRow });
      return chain;
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: AUTH_USER } }) },
  } as never);
  vi.mocked(getSelectedOrgId).mockResolvedValue("org-1" as never);
});

describe("getCurrentUser — embedded team memberships (hot path)", () => {
  it("derives team_ids from the embedded person_teams, excluding left teams", async () => {
    const tables: string[] = [];
    const person = {
      id: "p-1",
      name: "Maryam",
      email: "maryam@autometa.dev",
      role: "org_owner",
      job_title: null,
      avatar_url: null,
      is_on_leave: false,
      auth_user_id: "auth-1",
      org_id: "org-1",
      organizations: { name: "Acme" },
      person_teams: [
        { team_id: "t-active", left_team_at: null },
        { team_id: "t-left", left_team_at: "2025-01-01T00:00:00Z" },
      ],
    };
    vi.mocked(createAdminClient).mockReturnValue(
      makeAdmin(person, tables) as never,
    );

    const user = await getCurrentUser();

    expect(user?.id).toBe("p-1");
    expect(user?.team_ids).toEqual(["t-active"]); // left team excluded
    expect(user?.org_name).toBe("Acme");
  });

  it("makes NO separate person_teams query (saved round-trip)", async () => {
    const tables: string[] = [];
    const person = {
      id: "p-1",
      name: "M",
      email: "m@x.dev",
      role: "member",
      job_title: null,
      avatar_url: null,
      is_on_leave: false,
      auth_user_id: "auth-1",
      org_id: "org-1",
      organizations: { name: "Acme" },
      person_teams: [],
    };
    vi.mocked(createAdminClient).mockReturnValue(
      makeAdmin(person, tables) as never,
    );

    await getCurrentUser();

    expect(tables).toContain("people");
    expect(tables).not.toContain("person_teams");
  });

  it("returns empty team_ids when the person has no memberships", async () => {
    const tables: string[] = [];
    const person = {
      id: "p-1",
      name: "M",
      email: "m@x.dev",
      role: "member",
      job_title: null,
      avatar_url: null,
      is_on_leave: false,
      auth_user_id: "auth-1",
      org_id: "org-1",
      organizations: { name: "Acme" },
      person_teams: null,
    };
    vi.mocked(createAdminClient).mockReturnValue(
      makeAdmin(person, tables) as never,
    );

    const user = await getCurrentUser();
    expect(user?.team_ids).toEqual([]);
  });
});
