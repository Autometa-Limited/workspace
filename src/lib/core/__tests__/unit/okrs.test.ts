import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getCompanyOKRsCore,
  listCompanyOKRsCore,
  getCompanyOKRByIdCore,
  createCompanyOKRCore,
  updateCompanyOKRCore,
  deleteCompanyOKRCore,
  getTeamOKRsCore,
  listTeamOKRsCore,
  getTeamOKRByIdCore,
  createTeamOKRCore,
  updateTeamOKRCore,
  deleteTeamOKRCore,
  addCompanyKeyResultCore,
  addTeamKeyResultCore,
  updateKeyResultCore,
  deleteKeyResultCore,
  closeCompanyOKRCore,
  closeTeamOKRCore,
  getOKRByIdCore,
} from "../../okrs";
import { createMockSupabase, asSupabase } from "../setup";
import { ownerCtx, memberCtx, memberNoTeamCtx } from "../fixtures/contexts";

vi.mock("../../audit", () => ({
  logCreate: vi.fn(),
  logUpdate: vi.fn(),
  logDelete: vi.fn(),
  toAuditContext: vi.fn((ctx) => ({ orgId: ctx.orgId, actorId: ctx.personId })),
}));

function companyOKR(overrides: Record<string, unknown> = {}) {
  return {
    id: "cokr-1",
    org_id: "org-test-123",
    objective: "Grow revenue",
    description: null,
    owner_id: null,
    period_id: null,
    status: "active",
    progress_percent: 0,
    archived_at: null,
    closed_at: null,
    closing_remarks: null,
    display_order: 0,
    created_at: "2026-04-01T00:00:00Z",
    updated_at: "2026-04-01T00:00:00Z",
    ...overrides,
  };
}

function teamOKR(overrides: Record<string, unknown> = {}) {
  return {
    id: "tokr-1",
    org_id: "org-test-123",
    team_id: "team-1",
    objective: "Ship Q1",
    description: null,
    owner_id: null,
    period_id: null,
    parent_okr_id: null,
    status: "active",
    progress_percent: 0,
    archived_at: null,
    closed_at: null,
    closing_remarks: null,
    display_order: 0,
    created_at: "2026-04-01T00:00:00Z",
    updated_at: "2026-04-01T00:00:00Z",
    ...overrides,
  };
}

describe("OKRs Core", () => {
  let mock: ReturnType<typeof createMockSupabase>;

  beforeEach(() => {
    mock = createMockSupabase();
    vi.clearAllMocks();
  });

  // ======================================================
  // Company OKRs
  // ======================================================

  describe("getCompanyOKRsCore", () => {
    it("returns empty list for non-owner without DB call", async () => {
      const result = await getCompanyOKRsCore(
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toEqual([]);
      expect(mock.client.from).not.toHaveBeenCalled();
    });

    it("returns OKRs for org_owner", async () => {
      mock.mockResult([companyOKR()]);
      const result = await getCompanyOKRsCore(
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toHaveLength(1);
    });

    it("returns DB error message on failure", async () => {
      mock.mockError("db down");
      const result = await getCompanyOKRsCore(
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("db down");
    });
  });

  describe("listCompanyOKRsCore", () => {
    it("calculates progress as average of capped KR percentages", async () => {
      mock.mockResult([
        {
          id: "c1",
          objective: "x",
          description: null,
          status: "active",
          progress_percent: 0,
          key_results: [
            { id: "k1", title: "a", target_value: 100, current_value: 50 },
            { id: "k2", title: "b", target_value: 200, current_value: 400 },
          ],
        },
      ]);
      const result = await listCompanyOKRsCore(
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        // (50% + 100% capped) / 2 = 75
        expect(result.data[0]!.progress).toBe(75);
      }
    });

    it("returns 0 progress when no key results exist", async () => {
      mock.mockResult([
        {
          id: "c1",
          objective: "x",
          description: null,
          status: "active",
          progress_percent: 0,
          key_results: [],
        },
      ]);
      const result = await listCompanyOKRsCore(
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data[0]!.progress).toBe(0);
    });

    it("ignores key results without a target_value", async () => {
      mock.mockResult([
        {
          id: "c1",
          objective: "x",
          description: null,
          status: "active",
          progress_percent: 0,
          key_results: [
            { id: "k1", title: "a", current_value: 50 },
            { id: "k2", title: "b", target_value: 100, current_value: 100 },
          ],
        },
      ]);
      const result = await listCompanyOKRsCore(
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data[0]!.progress).toBe(50);
    });

    it("returns DB error on query failure", async () => {
      mock.mockError("boom");
      const result = await listCompanyOKRsCore(
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("boom");
    });
  });

  describe("getCompanyOKRByIdCore", () => {
    it("returns the OKR when found", async () => {
      mock.mockResult(companyOKR());
      const result = await getCompanyOKRByIdCore(
        "cokr-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok && result.data) expect(result.data.id).toBe("cokr-1");
    });

    it("returns ok(null) when not found (treats DB error as missing)", async () => {
      mock.mockError("not found");
      const result = await getCompanyOKRByIdCore(
        "ghost",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toBeNull();
    });
  });

  describe("createCompanyOKRCore", () => {
    it("denies creation by non-owner", async () => {
      const result = await createCompanyOKRCore(
        { objective: "X" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("Only org owners can create company OKRs");
    });

    it("creates OKR with defaults filled in", async () => {
      mock.mockResult(companyOKR());
      const result = await createCompanyOKRCore(
        { objective: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data.key_results).toEqual([]);
    });

    it("returns DB error message on insert failure", async () => {
      mock.mockError("dup");
      const result = await createCompanyOKRCore(
        { objective: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("dup");
    });
  });

  describe("updateCompanyOKRCore", () => {
    it("denies update by non-owner", async () => {
      const result = await updateCompanyOKRCore(
        "cokr-1",
        { objective: "X" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("Only org owners can update company OKRs");
    });

    it("returns 'OKR not found' when fetch returns nothing", async () => {
      mock.mockResult(null);
      const result = await updateCompanyOKRCore(
        "ghost",
        { objective: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("OKR not found");
    });

    it("updates and returns the new OKR", async () => {
      mock.mockSequence([
        { data: companyOKR() },
        { data: companyOKR({ objective: "Renamed" }) },
      ]);
      const result = await updateCompanyOKRCore(
        "cokr-1",
        { objective: "Renamed" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data.objective).toBe("Renamed");
    });

    it("returns DB error on update failure", async () => {
      mock.mockSequence([
        { data: companyOKR() },
        { error: { message: "fail" } },
      ]);
      const result = await updateCompanyOKRCore(
        "cokr-1",
        { objective: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("fail");
    });
  });

  describe("deleteCompanyOKRCore", () => {
    it("denies delete by non-owner", async () => {
      const result = await deleteCompanyOKRCore(
        "cokr-1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("Only org owners can delete company OKRs");
    });

    it("returns 'OKR not found' when fetch returns nothing", async () => {
      mock.mockResult(null);
      const result = await deleteCompanyOKRCore(
        "ghost",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("OKR not found");
    });

    it("archives KRs and tasks when KRs exist, then archives the OKR", async () => {
      mock.mockSequence([
        { data: companyOKR() },
        { data: [{ id: "kr1" }, { id: "kr2" }] }, // KRs to find
        { data: null }, // archive tasks
        { data: null }, // archive KRs
        { data: null }, // archive OKR
      ]);
      const result = await deleteCompanyOKRCore(
        "cokr-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      expect(mock.client.from).toHaveBeenCalledWith("tasks");
    });

    it("skips task archival when OKR has no KRs", async () => {
      mock.mockSequence([
        { data: companyOKR() },
        { data: [] }, // no KRs
        { data: null }, // archive KRs (no-op)
        { data: null }, // archive OKR
      ]);
      const result = await deleteCompanyOKRCore(
        "cokr-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });

    it("returns DB error on archive failure", async () => {
      mock.mockSequence([
        { data: companyOKR() },
        { data: [] },
        { data: null },
        { error: { message: "boom" } },
      ]);
      const result = await deleteCompanyOKRCore(
        "cokr-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("boom");
    });
  });

  // ======================================================
  // Team OKRs
  // ======================================================

  describe("getTeamOKRsCore", () => {
    it("returns empty list for member with no teams (early-exits before query runs)", async () => {
      const result = await getTeamOKRsCore(
        memberNoTeamCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toEqual([]);
    });

    it("filters by ctx.teamIds for non-owner", async () => {
      mock.mockResult([teamOKR()]);
      const result = await getTeamOKRsCore(memberCtx, asSupabase(mock.client));
      expect(result.ok).toBe(true);
      expect(mock.client.in).toHaveBeenCalledWith("team_id", memberCtx.teamIds);
    });

    it("returns DB error on failure", async () => {
      mock.mockError("nope");
      const result = await getTeamOKRsCore(ownerCtx, asSupabase(mock.client));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("nope");
    });
  });

  describe("listTeamOKRsCore", () => {
    it("calculates progress from tasks when KRs have linked tasks", async () => {
      mock.mockResult([
        {
          id: "t1",
          objective: "x",
          description: null,
          team_id: "team-1",
          status: "active",
          progress_percent: 0,
          team: { id: "team-1", name: "Eng" },
          key_results: [
            {
              id: "k1",
              title: "a",
              target_value: 100,
              current_value: 0,
              unit: "%",
              tasks: [
                { id: "t1", status: "done" },
                { id: "t2", status: "todo" },
              ],
            },
          ],
        },
      ]);
      const result = await listTeamOKRsCore(
        {},
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data[0]!.progress).toBe(50);
        expect(result.data[0]!.key_results[0]!.done_tasks).toBe(1);
      }
    });

    it("falls back to current/target value when KR has no tasks", async () => {
      mock.mockResult([
        {
          id: "t1",
          objective: "x",
          description: null,
          team_id: "team-1",
          status: "active",
          progress_percent: 0,
          team: [{ id: "team-1", name: "Eng" }],
          key_results: [
            {
              id: "k1",
              title: "a",
              target_value: 100,
              current_value: 25,
              unit: "%",
              tasks: [],
            },
          ],
        },
      ]);
      const result = await listTeamOKRsCore(
        {},
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data[0]!.progress).toBe(25);
        expect(result.data[0]!.team).toEqual({ id: "team-1", name: "Eng" });
      }
    });

    it("filters by team_id when provided", async () => {
      mock.mockResult([]);
      await listTeamOKRsCore(
        { team_id: "team-2" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(mock.client.eq).toHaveBeenCalledWith("team_id", "team-2");
    });

    it("returns empty for non-owner without teams", async () => {
      const result = await listTeamOKRsCore(
        {},
        memberNoTeamCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toEqual([]);
    });

    it("returns DB error on failure", async () => {
      mock.mockError("nope");
      const result = await listTeamOKRsCore(
        {},
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("nope");
    });
  });

  describe("getTeamOKRByIdCore", () => {
    it("returns the OKR when found", async () => {
      mock.mockResult(teamOKR());
      const result = await getTeamOKRByIdCore(
        "tokr-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok && result.data) expect(result.data.id).toBe("tokr-1");
    });

    it("returns ok(null) when not found", async () => {
      mock.mockError("missing");
      const result = await getTeamOKRByIdCore(
        "ghost",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toBeNull();
    });
  });

  describe("createTeamOKRCore", () => {
    it("denies creation by non-team-member", async () => {
      const result = await createTeamOKRCore(
        { team_id: "team-other", objective: "X" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "Not authorized to create OKRs for this team",
        );
    });

    it("creates OKR for team-member", async () => {
      mock.mockResult(teamOKR());
      const result = await createTeamOKRCore(
        { team_id: "team-1", objective: "X" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data.key_results).toEqual([]);
    });

    it("returns DB error on insert failure", async () => {
      mock.mockError("dup");
      const result = await createTeamOKRCore(
        { team_id: "team-1", objective: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("dup");
    });
  });

  describe("updateTeamOKRCore", () => {
    it("returns 'OKR not found' when missing", async () => {
      mock.mockResult(null);
      const result = await updateTeamOKRCore(
        "ghost",
        { objective: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("OKR not found");
    });

    it("denies update when member lacks team access", async () => {
      mock.mockResult(teamOKR({ team_id: "team-other" }));
      const result = await updateTeamOKRCore(
        "tokr-1",
        { objective: "X" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("Not authorized to update this OKR");
    });

    it("updates successfully for team-member", async () => {
      mock.mockSequence([
        { data: teamOKR() },
        { data: teamOKR({ objective: "Renamed" }) },
      ]);
      const result = await updateTeamOKRCore(
        "tokr-1",
        { objective: "Renamed" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data.objective).toBe("Renamed");
    });

    it("returns DB error on update failure", async () => {
      mock.mockSequence([{ data: teamOKR() }, { error: { message: "fail" } }]);
      const result = await updateTeamOKRCore(
        "tokr-1",
        { objective: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("fail");
    });
  });

  describe("deleteTeamOKRCore", () => {
    it("returns 'OKR not found' when missing", async () => {
      mock.mockResult(null);
      const result = await deleteTeamOKRCore(
        "ghost",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("OKR not found");
    });

    it("denies delete when member lacks team access", async () => {
      mock.mockResult(teamOKR({ team_id: "team-other" }));
      const result = await deleteTeamOKRCore(
        "tokr-1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("Not authorized to delete this OKR");
    });

    it("archives KRs, tasks, then OKR on success", async () => {
      mock.mockSequence([
        { data: teamOKR() },
        { data: [{ id: "kr1" }] },
        { data: null }, // archive tasks
        { data: null }, // archive KRs
        { data: null }, // archive OKR
      ]);
      const result = await deleteTeamOKRCore(
        "tokr-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });

    it("skips task archival when no KRs exist", async () => {
      mock.mockSequence([
        { data: teamOKR() },
        { data: [] },
        { data: null },
        { data: null },
      ]);
      const result = await deleteTeamOKRCore(
        "tokr-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });

    it("returns DB error on archive failure", async () => {
      mock.mockSequence([
        { data: teamOKR() },
        { data: [] },
        { data: null },
        { error: { message: "boom" } },
      ]);
      const result = await deleteTeamOKRCore(
        "tokr-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("boom");
    });
  });

  // ======================================================
  // Key Results
  // ======================================================

  describe("addCompanyKeyResultCore", () => {
    it("denies non-owner", async () => {
      const result = await addCompanyKeyResultCore(
        "cokr-1",
        { title: "X" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "Only org owners can add company key results",
        );
    });

    it("returns 'OKR not found' when OKR missing", async () => {
      mock.mockResult(null);
      const result = await addCompanyKeyResultCore(
        "ghost",
        { title: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("OKR not found or not authorized");
    });

    it("creates KR with default values", async () => {
      mock.mockSequence([
        { data: { id: "cokr-1" } },
        { data: { id: "kr-new", title: "X", target_value: 100 } },
      ]);
      const result = await addCompanyKeyResultCore(
        "cokr-1",
        { title: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });

    it("returns DB error on insert failure", async () => {
      mock.mockSequence([
        { data: { id: "cokr-1" } },
        { error: { message: "fail" } },
      ]);
      const result = await addCompanyKeyResultCore(
        "cokr-1",
        { title: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("fail");
    });
  });

  describe("addTeamKeyResultCore", () => {
    it("returns 'OKR not found' when missing", async () => {
      mock.mockResult(null);
      const result = await addTeamKeyResultCore(
        "ghost",
        { title: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("OKR not found");
    });

    it("denies when member lacks team access", async () => {
      mock.mockResult({ team_id: "team-other" });
      const result = await addTeamKeyResultCore(
        "tokr-1",
        { title: "X" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "Not authorized to add key results to this OKR",
        );
    });

    it("creates KR for member of the team", async () => {
      mock.mockSequence([
        { data: { team_id: "team-1" } },
        { data: { id: "kr-new", title: "X", target_value: 100 } },
      ]);
      const result = await addTeamKeyResultCore(
        "tokr-1",
        { title: "X" },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });

    it("returns DB error on insert failure", async () => {
      mock.mockSequence([
        { data: { team_id: "team-1" } },
        { error: { message: "boom" } },
      ]);
      const result = await addTeamKeyResultCore(
        "tokr-1",
        { title: "X" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("boom");
    });
  });

  describe("updateKeyResultCore", () => {
    it("returns 'Key result not found' when KR missing", async () => {
      mock.mockResult(null);
      const result = await updateKeyResultCore(
        "company",
        "ghost",
        { current_value: 50 },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Key result not found");
    });

    it("returns 'Not authorized' when OKR doesn't belong to org", async () => {
      mock.mockSequence([
        { data: { id: "kr-1", okr_id: "cokr-1" } },
        { data: null },
      ]);
      const result = await updateKeyResultCore(
        "company",
        "kr-1",
        { current_value: 50 },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("Not authorized to update this key result");
    });

    it("denies non-owner from editing company KR", async () => {
      mock.mockSequence([
        { data: { id: "kr-1", okr_id: "cokr-1" } },
        { data: { id: "cokr-1", org_id: "org-test-123" } },
      ]);
      const result = await updateKeyResultCore(
        "company",
        "kr-1",
        { current_value: 50 },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "Only organization owners can update company key results",
        );
    });

    it("denies non-owner from editing team KR they aren't on", async () => {
      mock.mockSequence([
        { data: { id: "kr-1", okr_id: "tokr-1" } },
        {
          data: { id: "tokr-1", org_id: "org-test-123", team_id: "team-other" },
        },
      ]);
      const result = await updateKeyResultCore(
        "team",
        "kr-1",
        { current_value: 50 },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "You can only update key results for your team",
        );
    });

    it("updates successfully when permission checks pass", async () => {
      mock.mockSequence([
        { data: { id: "kr-1", okr_id: "tokr-1" } },
        {
          data: { id: "tokr-1", org_id: "org-test-123", team_id: "team-1" },
        },
        { data: { id: "kr-1", current_value: 50 } },
      ]);
      const result = await updateKeyResultCore(
        "team",
        "kr-1",
        { current_value: 50 },
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });

    it("returns DB error on update failure", async () => {
      mock.mockSequence([
        { data: { id: "kr-1", okr_id: "cokr-1" } },
        { data: { id: "cokr-1", org_id: "org-test-123" } },
        { error: { message: "fail" } },
      ]);
      const result = await updateKeyResultCore(
        "company",
        "kr-1",
        { current_value: 50 },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("fail");
    });
  });

  describe("deleteKeyResultCore", () => {
    it("returns 'Key result not found' when missing", async () => {
      mock.mockResult(null);
      const result = await deleteKeyResultCore(
        "company",
        "ghost",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("Key result not found");
    });

    it("returns 'Not authorized' when OKR doesn't belong to org", async () => {
      mock.mockSequence([
        { data: { id: "kr-1", okr_id: "cokr-1" } },
        { data: null },
      ]);
      const result = await deleteKeyResultCore(
        "company",
        "kr-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("Not authorized to delete this key result");
    });

    it("denies non-owner from deleting company KR", async () => {
      mock.mockSequence([
        { data: { id: "kr-1", okr_id: "cokr-1" } },
        { data: { id: "cokr-1", org_id: "org-test-123" } },
      ]);
      const result = await deleteKeyResultCore(
        "company",
        "kr-1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe(
          "Only organization owners can delete company key results",
        );
    });

    it("denies non-owner from deleting team KR they aren't on", async () => {
      mock.mockSequence([
        { data: { id: "kr-1", okr_id: "tokr-1" } },
        {
          data: { id: "tokr-1", org_id: "org-test-123", team_id: "team-other" },
        },
      ]);
      const result = await deleteKeyResultCore(
        "team",
        "kr-1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("Not authorized to delete this key result");
    });

    it("archives the KR and its tasks on success", async () => {
      mock.mockSequence([
        { data: { id: "kr-1", okr_id: "tokr-1" } },
        {
          data: { id: "tokr-1", org_id: "org-test-123", team_id: "team-1" },
        },
        { data: null }, // archive KR
        { data: null }, // archive tasks
      ]);
      const result = await deleteKeyResultCore(
        "team",
        "kr-1",
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });

    it("returns DB error on archive failure", async () => {
      mock.mockSequence([
        { data: { id: "kr-1", okr_id: "cokr-1" } },
        { data: { id: "cokr-1", org_id: "org-test-123" } },
        { error: { message: "fail" } },
      ]);
      const result = await deleteKeyResultCore(
        "company",
        "kr-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("fail");
    });
  });

  // ======================================================
  // Close OKRs
  // ======================================================

  describe("closeCompanyOKRCore", () => {
    it("denies non-owner", async () => {
      const result = await closeCompanyOKRCore(
        "cokr-1",
        {},
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("Only org owners can close company OKRs");
    });

    it("returns 'OKR not found' when missing", async () => {
      mock.mockResult(null);
      const result = await closeCompanyOKRCore(
        "ghost",
        {},
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("OKR not found");
    });

    it("returns DB error on close failure", async () => {
      mock.mockSequence([
        { data: companyOKR() },
        { error: { message: "fail" } },
      ]);
      const result = await closeCompanyOKRCore(
        "cokr-1",
        {},
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("fail");
    });

    it("closes OKR and unlinks affected blockers", async () => {
      mock.mockSequence([
        { data: companyOKR() }, // fetch existing
        { data: companyOKR({ status: "closed" }) }, // close OKR
        { data: [{ id: "kr1" }] }, // KRs
        { data: [{ id: "task1" }] }, // archived tasks
        {
          data: [
            {
              id: "blk1",
              title: "Blocker",
              owner_id: "p1",
              reporter_id: "p2",
            },
          ],
        }, // affected blockers
        { data: null }, // unlink okr
        { data: null }, // unlink kr
        { data: null }, // unlink task
      ]);
      const result = await closeCompanyOKRCore(
        "cokr-1",
        { closing_remarks: "done" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.unlinkedBlockers).toHaveLength(1);
        expect(result.data.unlinkedBlockers[0]!.id).toBe("blk1");
      }
    });

    it("handles OKR with no KRs", async () => {
      mock.mockSequence([
        { data: companyOKR() },
        { data: companyOKR({ status: "closed" }) },
        { data: [] }, // no KRs
        { data: [] }, // no affected blockers
        { data: null }, // unlink okr
      ]);
      const result = await closeCompanyOKRCore(
        "cokr-1",
        {},
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
    });
  });

  describe("closeTeamOKRCore", () => {
    it("returns 'OKR not found' when missing", async () => {
      mock.mockResult(null);
      const result = await closeTeamOKRCore(
        "ghost",
        {},
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("OKR not found");
    });

    it("denies non-team-member", async () => {
      mock.mockResult(teamOKR({ team_id: "team-other" }));
      const result = await closeTeamOKRCore(
        "tokr-1",
        {},
        memberCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toBe("Not authorized to close this OKR");
    });

    it("returns DB error on close failure", async () => {
      mock.mockSequence([{ data: teamOKR() }, { error: { message: "boom" } }]);
      const result = await closeTeamOKRCore(
        "tokr-1",
        {},
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("boom");
    });

    it("closes OKR and returns affected blockers", async () => {
      mock.mockSequence([
        { data: teamOKR() },
        { data: teamOKR({ status: "closed" }) },
        { data: [{ id: "kr1" }] },
        { data: [{ id: "task1" }] },
        {
          data: [{ id: "blk1", title: "X", owner_id: null, reporter_id: "p1" }],
        },
        { data: null },
        { data: null },
        { data: null },
      ]);
      const result = await closeTeamOKRCore(
        "tokr-1",
        { closing_remarks: "done" },
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.unlinkedBlockers[0]!.owner_id).toBeNull();
        expect(result.data.unlinkedBlockers[0]!.reporter_id).toBe("p1");
      }
    });
  });

  // ======================================================
  // Helper: getOKRByIdCore
  // ======================================================

  describe("getOKRByIdCore", () => {
    it("returns company OKR if found", async () => {
      mock.mockResult(companyOKR());
      const result = await getOKRByIdCore(
        "cokr-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok && result.data) expect(result.data.type).toBe("company");
    });

    it("falls back to team OKR if company miss", async () => {
      mock.mockSequence([
        { error: { message: "no" } }, // company miss
        { data: teamOKR() }, // team hit
      ]);
      const result = await getOKRByIdCore(
        "tokr-1",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok && result.data) expect(result.data.type).toBe("team");
    });

    it("returns null when neither hit", async () => {
      mock.mockSequence([
        { error: { message: "no" } },
        { error: { message: "no" } },
      ]);
      const result = await getOKRByIdCore(
        "ghost",
        ownerCtx,
        asSupabase(mock.client),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toBeNull();
    });
  });
});
