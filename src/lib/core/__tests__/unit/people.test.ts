import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getPeopleCore,
  getPersonByIdCore,
  getPeopleWithStatsCore,
  getMyInfoCore,
  createPersonCore,
  updatePersonCore,
  deactivatePersonCore,
  reactivatePersonCore,
  addPersonToTeamCore,
  removePersonFromTeamCore,
} from "../../people";
import { createMockSupabase, asSupabase } from "../setup";
import { ownerCtx, memberCtx, memberNoTeamCtx } from "../fixtures/contexts";

vi.mock("../../audit", () => ({
  logCreate: vi.fn(),
  logUpdate: vi.fn(),
  logDelete: vi.fn(),
  toAuditContext: vi.fn((ctx) => ({ orgId: ctx.orgId, actorId: ctx.personId })),
}));

function person(overrides: Record<string, unknown> = {}) {
  return {
    id: "p1",
    org_id: "org-test-123",
    name: "Adil",
    email: "adil@x.com",
    role: "member",
    job_title: null,
    is_active: true,
    is_on_leave: false,
    created_at: "2026-04-01T00:00:00Z",
    ...overrides,
  };
}

describe("People Core", () => {
  let mock: ReturnType<typeof createMockSupabase>;

  beforeEach(() => {
    mock = createMockSupabase();
    vi.clearAllMocks();
  });

  describe("getPeopleCore", () => {
    it("returns team-scoped people when teamId option is set", async () => {
      mock.mockResult([
        { person: { id: "p1", name: "Adil", email: "a@x", role: "member" } },
        {
          person: [{ id: "p2", name: "Maryam", email: "m@x", role: "member" }],
        },
      ]);
      const result = await getPeopleCore(ownerCtx, asSupabase(mock.client), {
        teamId: "team-1",
      });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.map((p) => p.name)).toEqual(["Adil", "Maryam"]);
      }
    });

    it("returns error on team-scoped query failure", async () => {
      mock.mockError("db down");
      const result = await getPeopleCore(ownerCtx, asSupabase(mock.client), {
        teamId: "team-1",
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Failed to fetch people");
    });

    it("returns all people for org_owner with no teamId", async () => {
      mock.mockResult([person()]);
      const result = await getPeopleCore(ownerCtx, asSupabase(mock.client));
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toHaveLength(1);
    });

    it("returns error on owner query failure", async () => {
      mock.mockError("nope");
      const result = await getPeopleCore(ownerCtx, asSupabase(mock.client));
      expect(result.ok).toBe(false);
    });

    it("returns empty list for member with no teams", async () => {
      const result = await getPeopleCore(
        memberNoTeamCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toEqual([]);
    });

    it("returns error when team_members fetch fails", async () => {
      mock.mockError("members down");
      const result = await getPeopleCore(memberCtx, asSupabase(mock.client));
      expect(result.ok).toBe(false);
    });

    it("returns empty list when team has no members", async () => {
      mock.mockSequence([{ data: [] }]);
      const result = await getPeopleCore(memberCtx, asSupabase(mock.client));
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toEqual([]);
    });

    it("returns deduplicated people from member's teams", async () => {
      mock.mockSequence([
        {
          data: [
            { person_id: "p1" },
            { person_id: "p1" }, // duplicate (multi-team membership)
            { person_id: "p2" },
          ],
        },
        { data: [person({ id: "p1" }), person({ id: "p2" })] },
      ]);
      const result = await getPeopleCore(memberCtx, asSupabase(mock.client));
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toHaveLength(2);
    });

    it("returns error when final people query fails for member", async () => {
      mock.mockSequence([
        { data: [{ person_id: "p1" }] },
        { error: { message: "boom" } },
      ]);
      const result = await getPeopleCore(memberCtx, asSupabase(mock.client));
      expect(result.ok).toBe(false);
    });
  });

  describe("getPersonByIdCore", () => {
    it("returns person with team memberships", async () => {
      mock.mockSequence([
        { data: person() },
        {
          data: [
            {
              allocation_percent: 75,
              is_primary: true,
              team: { id: "team-1", name: "Eng" },
            },
            {
              allocation_percent: null,
              is_primary: null,
              team: [{ id: "team-2", name: "Ops" }],
            },
          ],
        },
      ]);
      const result = await getPersonByIdCore(
        "p1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.teams).toHaveLength(2);
        expect(result.data.teams[1]!.allocation_percent).toBe(100); // default
      }
    });

    it("returns 'Person not found' on query error", async () => {
      mock.mockError("missing");
      const result = await getPersonByIdCore(
        "ghost",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Person not found");
    });
  });

  describe("getPeopleWithStatsCore", () => {
    it("aggregates task and KR ownership counts per person", async () => {
      mock.mockSequence([
        {
          data: [
            {
              ...person({ id: "p1" }),
              person_teams: [
                {
                  allocation_percent: 100,
                  is_primary: true,
                  left_team_at: null,
                  team: { id: "t1", name: "Eng" },
                },
                {
                  allocation_percent: 50,
                  is_primary: false,
                  left_team_at: "2026-03-01",
                  team: { id: "t2", name: "Ops" },
                },
              ],
            },
            {
              ...person({ id: "p2", is_on_leave: null }),
              person_teams: [],
            },
          ],
        },
        {
          data: [
            { assignee_id: "p1" },
            { assignee_id: "p1" },
            { assignee_id: "p2" },
            { assignee_id: null },
          ],
        },
        { data: [{ owner_id: "p1" }] },
        { data: [{ owner_id: "p2" }, { owner_id: null }] },
      ]);
      const result = await getPeopleWithStatsCore(
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        const p1 = result.data.find((p) => p.id === "p1")!;
        const p2 = result.data.find((p) => p.id === "p2")!;
        expect(p1.open_tasks).toBe(2);
        expect(p1.owned_krs).toBe(1);
        expect(p1.teams).toHaveLength(1); // left_team filtered out
        expect(p2.is_on_leave).toBe(false); // null defaults to false
      }
    });

    it("returns error when people query fails", async () => {
      mock.mockError("nope");
      const result = await getPeopleWithStatsCore(
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("handles team returned as array from Supabase join", async () => {
      mock.mockSequence([
        {
          data: [
            {
              ...person({ id: "p1" }),
              person_teams: [
                {
                  allocation_percent: 100,
                  is_primary: false,
                  left_team_at: null,
                  team: [{ id: "t1", name: "Eng" }],
                },
              ],
            },
          ],
        },
        { data: [] },
        { data: [] },
        { data: [] },
      ]);
      const result = await getPeopleWithStatsCore(
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data[0]!.teams[0]!.name).toBe("Eng");
      }
    });
  });

  describe("getMyInfoCore", () => {
    it("returns context info enriched with org name/slug", async () => {
      mock.mockResult({
        id: "org-test-123",
        name: "Autometa",
        slug: "autometa",
      });
      const result = await getMyInfoCore(ownerCtx, asSupabase(mock.client));
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.orgName).toBe("Autometa");
        expect(result.data.orgSlug).toBe("autometa");
      }
    });

    it("returns context info even when org lookup misses", async () => {
      mock.mockResult(null);
      const result = await getMyInfoCore(ownerCtx, asSupabase(mock.client));
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.orgName).toBeUndefined();
        expect(result.data.role).toBe("org_owner");
      }
    });
  });

  describe("createPersonCore", () => {
    it("denies non-owner", async () => {
      const result = await createPersonCore(
        { name: "X", email: "x@x", role: "member" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("Only organization owners can create people");
    });

    it("rejects invalid role", async () => {
      const result = await createPersonCore(
        // @ts-expect-error — test asserts runtime validation rejects roles
        // that the static type doesn't permit.
        { name: "X", email: "x@x", role: "admin" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/Invalid role/);
    });

    it("creates person with valid input", async () => {
      mock.mockResult(person());
      const result = await createPersonCore(
        { name: "Adil", email: "adil@x", role: "member" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });

    it("returns DB error on insert failure", async () => {
      mock.mockError("dup email");
      const result = await createPersonCore(
        { name: "X", email: "x@x", role: "member" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("dup email");
    });
  });

  describe("updatePersonCore", () => {
    it("denies non-owner", async () => {
      const result = await updatePersonCore(
        "p1",
        { name: "X" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("Only organization owners can update people");
    });

    it("rejects invalid role", async () => {
      const result = await updatePersonCore(
        "p1",
        // @ts-expect-error — runtime-validation test for an invalid role.
        { role: "admin" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/Invalid role/);
    });

    it("updates only specified fields", async () => {
      mock.mockSequence([
        { data: person() },
        { data: person({ name: "Renamed" }) },
      ]);
      const result = await updatePersonCore(
        "p1",
        {
          name: "Renamed",
          job_title: null,
          is_active: false,
          is_on_leave: true,
        },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      const updateCall = mock.client.update.mock.calls[0]![0] as Record<
        string,
        unknown
      >;
      expect(updateCall).toHaveProperty("name", "Renamed");
      expect(updateCall).toHaveProperty("job_title", null);
      expect(updateCall).toHaveProperty("is_active", false);
      expect(updateCall).toHaveProperty("is_on_leave", true);
    });

    it("returns DB error on update failure", async () => {
      mock.mockSequence([{ data: person() }, { error: { message: "boom" } }]);
      const result = await updatePersonCore(
        "p1",
        { name: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("boom");
    });
  });

  describe("deactivatePersonCore", () => {
    it("denies non-owner", async () => {
      const result = await deactivatePersonCore(
        "p1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "Only organization owners can deactivate people",
        );
    });

    it("prevents self-deactivation", async () => {
      const result = await deactivatePersonCore(
        ownerCtx.personId!,
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("You cannot deactivate yourself");
    });

    it("deactivates and returns id+name", async () => {
      mock.mockSequence([
        { data: person() },
        { data: { id: "p1", name: "Adil" } },
      ]);
      const result = await deactivatePersonCore(
        "p1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data.id).toBe("p1");
    });

    it("returns DB error on failure", async () => {
      mock.mockSequence([{ data: person() }, { error: { message: "fail" } }]);
      const result = await deactivatePersonCore(
        "p1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("fail");
    });
  });

  describe("reactivatePersonCore", () => {
    it("denies non-owner", async () => {
      const result = await reactivatePersonCore(
        "p1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "Only organization owners can reactivate people",
        );
    });

    it("reactivates successfully", async () => {
      mock.mockSequence([
        { data: person({ is_active: false }) },
        { data: person() },
      ]);
      const result = await reactivatePersonCore(
        "p1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });

    it("returns DB error on failure", async () => {
      mock.mockSequence([{ data: person() }, { error: { message: "boom" } }]);
      const result = await reactivatePersonCore(
        "p1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("boom");
    });
  });

  describe("addPersonToTeamCore", () => {
    it("denies non-owner", async () => {
      const result = await addPersonToTeamCore(
        "p1",
        "t1",
        {},
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "Only organization owners can manage team membership",
        );
    });

    it("inserts membership with default allocation/is_primary", async () => {
      mock.mockResult({ id: "pt-1" });
      const result = await addPersonToTeamCore(
        "p1",
        "t1",
        {},
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      const call = mock.client.insert.mock.calls[0]![0] as Record<
        string,
        unknown
      >;
      expect(call.allocation_percent).toBe(100);
      expect(call.is_primary).toBe(false);
    });

    it("respects custom allocation/is_primary", async () => {
      mock.mockResult({ id: "pt-1" });
      await addPersonToTeamCore(
        "p1",
        "t1",
        { allocation_percent: 50, is_primary: true },
        ownerCtx,
        asSupabase(mock.client),
      );
      const call = mock.client.insert.mock.calls[0]![0] as Record<
        string,
        unknown
      >;
      expect(call.allocation_percent).toBe(50);
      expect(call.is_primary).toBe(true);
    });

    it("returns DB error on insert failure", async () => {
      mock.mockError("dup");
      const result = await addPersonToTeamCore(
        "p1",
        "t1",
        {},
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("dup");
    });
  });

  describe("removePersonFromTeamCore", () => {
    it("denies non-owner", async () => {
      const result = await removePersonFromTeamCore(
        "p1",
        "t1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "Only organization owners can manage team membership",
        );
    });

    it("soft-deletes membership and audits", async () => {
      mock.mockSequence([
        { data: { id: "pt-1", person_id: "p1", team_id: "t1" } },
        { data: null }, // update success
      ]);
      const result = await removePersonFromTeamCore(
        "p1",
        "t1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });

    it("returns DB error on update failure", async () => {
      mock.mockSequence([
        { data: { id: "pt-1", person_id: "p1", team_id: "t1" } },
        { error: { message: "fail" } },
      ]);
      const result = await removePersonFromTeamCore(
        "p1",
        "t1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("fail");
    });
  });
});
