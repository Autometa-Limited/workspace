/**
 * Teams Core Unit Tests
 *
 * Covers CRUD, member management, visibility filtering, slug generation,
 * and owner-only guards.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  generateSlug,
  getTeamsCore,
  getUserVisibleTeamsCore,
  getTeamByIdCore,
  getTeamBySlugCore,
  createTeamCore,
  updateTeamCore,
  deleteTeamCore,
  permanentlyDeleteTeamCore,
  reactivateTeamCore,
  addTeamMemberCore,
  removeTeamMemberCore,
} from "../../teams";
import { createMockSupabase, asSupabase } from "../setup";
import { ownerCtx, memberCtx, memberNoTeamCtx } from "../fixtures/contexts";

vi.mock("../../audit", () => ({
  logCreate: vi.fn(),
  logUpdate: vi.fn(),
  logDelete: vi.fn(),
  toAuditContext: vi.fn((ctx) => ({ orgId: ctx.orgId, actorId: ctx.personId })),
}));

function createTeam(overrides: Record<string, unknown> = {}) {
  return {
    id: "team-1",
    org_id: "org-test-123",
    name: "Engineering",
    slug: "engineering",
    type: "revenue_center",
    description: null,
    is_active: true,
    created_at: "2026-04-01T00:00:00Z",
    ...overrides,
  };
}

describe("generateSlug", () => {
  it("lowercases and hyphenates whitespace", () => {
    expect(generateSlug("Content Pipeline")).toBe("content-pipeline");
  });

  it("strips characters outside [a-z 0-9 space hyphen]", () => {
    expect(generateSlug("Hello, World!")).toBe("hello-world");
  });

  it("collapses runs of hyphens / whitespace", () => {
    expect(generateSlug("foo   bar")).toBe("foo-bar");
    expect(generateSlug("foo---bar")).toBe("foo-bar");
  });
});

describe("Teams Core", () => {
  let mock: ReturnType<typeof createMockSupabase>;

  beforeEach(() => {
    mock = createMockSupabase();
    vi.clearAllMocks();
  });

  describe("getTeamsCore()", () => {
    it("returns active teams for the org", async () => {
      mock.mockResult([createTeam(), createTeam({ id: "team-2" })]);

      const result = await getTeamsCore(ownerCtx, asSupabase(mock.client));

      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toHaveLength(2);
      expect(mock.client.eq).toHaveBeenCalledWith("is_active", true);
    });

    it("returns error on DB failure", async () => {
      mock.mockError("boom");

      const result = await getTeamsCore(ownerCtx, asSupabase(mock.client));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Failed to fetch teams");
    });
  });

  describe("getUserVisibleTeamsCore()", () => {
    it("returns all teams for org_owner (delegates to getTeamsCore)", async () => {
      mock.mockResult([createTeam()]);

      const result = await getUserVisibleTeamsCore(
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });

    it("returns empty array for member with no teams", async () => {
      const result = await getUserVisibleTeamsCore(
        memberNoTeamCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toEqual([]);
    });

    it("scopes to member's teamIds", async () => {
      mock.mockResult([createTeam()]);

      await getUserVisibleTeamsCore(memberCtx, asSupabase(mock.client));

      expect(mock.client.in).toHaveBeenCalledWith("id", memberCtx.teamIds);
    });

    it("returns error on DB failure", async () => {
      mock.mockError("db down");

      const result = await getUserVisibleTeamsCore(
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });
  });

  describe("getTeamByIdCore()", () => {
    it("returns team with empty members list when none joined", async () => {
      mock.mockSequence([{ data: createTeam() }, { data: [] }]);

      const result = await getTeamByIdCore(
        "team-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.id).toBe("team-1");
        expect(result.data.members).toEqual([]);
      }
    });

    it("returns team with members mapped from person_teams", async () => {
      mock.mockSequence([
        { data: createTeam() },
        {
          data: [
            {
              allocation_percent: 100,
              is_primary: true,
              person: { id: "p1", name: "Adil", email: null, role: "member" },
            },
          ],
        },
      ]);

      const result = await getTeamByIdCore(
        "team-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.members).toHaveLength(1);
        expect(result.data.members[0].name).toBe("Adil");
      }
    });

    it("returns not-found error when team missing", async () => {
      mock.mockError("missing");

      const result = await getTeamByIdCore(
        "missing",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Team not found");
    });
  });

  describe("getTeamBySlugCore()", () => {
    it("returns the team when slug matches", async () => {
      mock.mockResult(createTeam({ slug: "engineering" }));

      const result = await getTeamBySlugCore(
        "engineering",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data?.slug).toBe("engineering");
    });

    it("returns null for unknown slug (maybeSingle → null)", async () => {
      mock.mockResult(null);

      const result = await getTeamBySlugCore(
        "ghost",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toBeNull();
    });

    it("returns error on DB failure", async () => {
      mock.mockError("boom");

      const result = await getTeamBySlugCore(
        "x",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });
  });

  describe("createTeamCore()", () => {
    it("denies non-owners", async () => {
      const result = await createTeamCore(
        { name: "Sales" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/only organization owners/i);
    });

    it("rejects duplicate slug for the org", async () => {
      mock.mockSequence([
        { data: { id: "existing-team" } }, // slug lookup returns hit
      ]);

      const result = await createTeamCore(
        { name: "Engineering" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/already exists/i);
    });

    it("auto-generates slug from name when not provided", async () => {
      mock.mockSequence([{ data: null }, { data: createTeam() }]);

      const result = await createTeamCore(
        { name: "Content Pipeline" },
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const insertArg = mock.client.insert.mock.calls[0]?.[0];
      expect(insertArg.slug).toBe("content-pipeline");
      expect(insertArg.type).toBe("revenue_center");
      expect(insertArg.is_active).toBe(true);
    });

    it("respects explicit slug when provided", async () => {
      mock.mockSequence([{ data: null }, { data: createTeam() }]);

      await createTeamCore(
        { name: "Content Pipeline", slug: "content-pipe" },
        ownerCtx,
        asSupabase(mock.client),
      );

      const insertArg = mock.client.insert.mock.calls[0]?.[0];
      expect(insertArg.slug).toBe("content-pipe");
    });
  });

  describe("updateTeamCore()", () => {
    it("denies non-owners", async () => {
      const result = await updateTeamCore(
        "team-1",
        { name: "x" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("regenerates slug when name changes and slug isn't given", async () => {
      mock.mockSequence([
        { data: createTeam() }, // existing
        { data: createTeam({ name: "New Name", slug: "new-name" }) }, // updated
      ]);

      await updateTeamCore(
        "team-1",
        { name: "New Name" },
        ownerCtx,
        asSupabase(mock.client),
      );

      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.slug).toBe("new-name");
    });

    it("only updates fields that were provided", async () => {
      mock.mockSequence([{ data: createTeam() }, { data: createTeam() }]);

      await updateTeamCore(
        "team-1",
        { description: "New description" },
        ownerCtx,
        asSupabase(mock.client),
      );

      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg).toEqual({ description: "New description" });
    });
  });

  describe("deleteTeamCore() — soft delete (is_active=false)", () => {
    it("denies non-owners", async () => {
      const result = await deleteTeamCore(
        "team-1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("sets is_active to false without hard-deleting", async () => {
      mock.mockSequence([
        { data: createTeam() },
        { data: { id: "team-1", name: "Engineering" } },
      ]);

      const result = await deleteTeamCore(
        "team-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg).toEqual({ is_active: false });
      expect(mock.client.delete).not.toHaveBeenCalled();
    });
  });

  describe("permanentlyDeleteTeamCore() — hard delete", () => {
    it("denies non-owners", async () => {
      const result = await permanentlyDeleteTeamCore(
        "team-1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("removes person_teams then hard-deletes the team", async () => {
      mock.mockSequence([
        { data: createTeam() },
        { data: null }, // person_teams delete
        { data: null }, // teams delete
      ]);

      const result = await permanentlyDeleteTeamCore(
        "team-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      expect(mock.client.delete).toHaveBeenCalled();
    });
  });

  describe("reactivateTeamCore()", () => {
    it("denies non-owners", async () => {
      const result = await reactivateTeamCore(
        "team-1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });

    it("flips is_active back to true", async () => {
      mock.mockSequence([
        { data: createTeam({ is_active: false }) },
        { data: createTeam({ is_active: true }) },
      ]);

      const result = await reactivateTeamCore(
        "team-1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg).toEqual({ is_active: true });
    });
  });

  describe("addTeamMemberCore()", () => {
    it("rejects duplicate membership", async () => {
      mock.mockSequence([{ data: { id: "existing-link" } }]);

      const result = await addTeamMemberCore(
        "team-1",
        "person-1",
        {},
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/already a member/i);
    });

    it("defaults allocation_percent to 100 and is_primary to false", async () => {
      mock.mockSequence([
        { data: null }, // no existing
        {
          data: {
            team_id: "team-1",
            person_id: "p1",
            allocation_percent: 100,
            is_primary: false,
          },
        },
      ]);

      await addTeamMemberCore(
        "team-1",
        "p1",
        {},
        ownerCtx,
        asSupabase(mock.client),
      );

      const insertArg = mock.client.insert.mock.calls[0]?.[0];
      expect(insertArg.allocation_percent).toBe(100);
      expect(insertArg.is_primary).toBe(false);
      expect(insertArg.joined_team_at).toBeTruthy();
    });

    it("respects explicit options", async () => {
      mock.mockSequence([
        { data: null },
        {
          data: {
            team_id: "team-1",
            person_id: "p1",
            allocation_percent: 50,
            is_primary: true,
          },
        },
      ]);

      await addTeamMemberCore(
        "team-1",
        "p1",
        { allocation_percent: 50, is_primary: true },
        ownerCtx,
        asSupabase(mock.client),
      );

      const insertArg = mock.client.insert.mock.calls[0]?.[0];
      expect(insertArg.allocation_percent).toBe(50);
      expect(insertArg.is_primary).toBe(true);
    });

    it("propagates DB error on insert failure", async () => {
      mock.mockSequence([
        { data: null },
        { error: { message: "Insert failed", code: "ERROR" } },
      ]);

      const result = await addTeamMemberCore(
        "team-1",
        "p1",
        {},
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });
  });

  describe("removeTeamMemberCore() — soft delete (left_team_at)", () => {
    it("sets left_team_at rather than deleting", async () => {
      mock.mockSequence([
        {
          data: {
            id: "link-1",
            team_id: "team-1",
            person_id: "p1",
            left_team_at: null,
          },
        },
        { data: null }, // update
      ]);

      const result = await removeTeamMemberCore(
        "team-1",
        "p1",
        ownerCtx,
        asSupabase(mock.client),
      );

      expect(result.ok).toBe(true);
      const updateArg = mock.client.update.mock.calls[0]?.[0];
      expect(updateArg.left_team_at).toBeTruthy();
      expect(mock.client.delete).not.toHaveBeenCalled();
    });

    it("propagates DB error on update failure", async () => {
      mock.mockSequence([
        {
          data: {
            id: "link-1",
            team_id: "team-1",
            person_id: "p1",
            left_team_at: null,
          },
        },
        { error: { message: "Write failed", code: "ERROR" } },
      ]);

      const result = await removeTeamMemberCore(
        "team-1",
        "p1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
    });
  });
});
