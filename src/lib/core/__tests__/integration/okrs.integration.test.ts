/**
 * OKRs Integration Tests
 *
 * Tests OKR operations against a real local Supabase database.
 * Run `supabase start` before running these tests.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import {
  createTestClient,
  seedTestData,
  cleanupTestData,
  cleanupDynamicData,
  isLocalSupabaseRunning,
  testOwnerCtx,
  testMemberCtx,
  TEST_TEAM_1_ID,
  TEST_TEAM_2_ID,
  uniqueId,
} from "../integration-setup";
import {
  getCompanyOKRsCore,
  createCompanyOKRCore,
  updateCompanyOKRCore,
  deleteCompanyOKRCore,
  getTeamOKRsCore,
  createTeamOKRCore,
  updateTeamOKRCore,
  deleteTeamOKRCore,
  addCompanyKeyResultCore,
  addTeamKeyResultCore,
  updateKeyResultCore,
  deleteKeyResultCore,
} from "../../okrs";
import type { SupabaseClient } from "@supabase/supabase-js";

const describeIntegration = isLocalSupabaseRunning() ? describe : describe.skip;

describeIntegration("OKRs Integration", () => {
  let supabase: SupabaseClient;

  beforeAll(async () => {
    supabase = createTestClient();
    await seedTestData(supabase);
  });

  afterAll(async () => {
    await cleanupTestData(supabase);
  });

  afterEach(async () => {
    await cleanupDynamicData(supabase);
  });

  describe("Company OKRs", () => {
    it("should create and retrieve a company OKR", async () => {
      const objective = `Company OKR ${uniqueId()}`;

      const createResult = await createCompanyOKRCore(
        { objective, description: "Test company objective" },
        testOwnerCtx,
        supabase
      );

      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      expect(createResult.data.objective).toBe(objective);
      expect(createResult.data.status).toBe("active");

      // Retrieve all
      const getResult = await getCompanyOKRsCore(testOwnerCtx, supabase);
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data.some((o) => o.objective === objective)).toBe(true);
    });

    it("should update company OKR", async () => {
      const createResult = await createCompanyOKRCore(
        { objective: "Update Test OKR" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const updateResult = await updateCompanyOKRCore(
        createResult.data.id,
        { objective: "Updated Company OKR", status: "achieved" },
        testOwnerCtx,
        supabase
      );

      expect(updateResult.ok).toBe(true);
      if (!updateResult.ok) return;

      expect(updateResult.data.objective).toBe("Updated Company OKR");
      expect(updateResult.data.status).toBe("achieved");
    });

    it("should delete company OKR", async () => {
      const createResult = await createCompanyOKRCore(
        { objective: "Delete Test OKR" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const deleteResult = await deleteCompanyOKRCore(createResult.data.id, testOwnerCtx, supabase);
      expect(deleteResult.ok).toBe(true);
    });

    it("should only allow owners to manage company OKRs", async () => {
      const createResult = await createCompanyOKRCore(
        { objective: "Member Attempt" },
        testMemberCtx,
        supabase
      );

      expect(createResult.ok).toBe(false);
      if (!createResult.ok) {
        expect(createResult.error).toContain("org owner");
      }
    });

    it("should add key results to company OKR", async () => {
      const createResult = await createCompanyOKRCore(
        { objective: "OKR with KRs" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const krResult = await addCompanyKeyResultCore(
        createResult.data.id,
        {
          title: "Increase revenue",
          target_value: 1000000,
          unit: "$",
        },
        testOwnerCtx,
        supabase
      );

      expect(krResult.ok).toBe(true);
      if (!krResult.ok) return;

      expect(krResult.data.title).toBe("Increase revenue");
      expect(krResult.data.target_value).toBe(1000000);
    });
  });

  describe("Team OKRs", () => {
    it("should create and retrieve a team OKR", async () => {
      const objective = `Team OKR ${uniqueId()}`;

      const createResult = await createTeamOKRCore(
        {
          team_id: TEST_TEAM_1_ID,
          objective,
          description: "Test team objective",
        },
        testOwnerCtx,
        supabase
      );

      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      expect(createResult.data.objective).toBe(objective);
      expect(createResult.data.team_id).toBe(TEST_TEAM_1_ID);

      // Retrieve all
      const getResult = await getTeamOKRsCore(testOwnerCtx, supabase);
      expect(getResult.ok).toBe(true);
      if (!getResult.ok) return;

      expect(getResult.data.some((o) => o.objective === objective)).toBe(true);
    });

    it("should update team OKR", async () => {
      const createResult = await createTeamOKRCore(
        { team_id: TEST_TEAM_1_ID, objective: "Update Team OKR" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const updateResult = await updateTeamOKRCore(
        createResult.data.id,
        { objective: "Updated Team OKR" },
        testOwnerCtx,
        supabase
      );

      expect(updateResult.ok).toBe(true);
      if (!updateResult.ok) return;

      expect(updateResult.data.objective).toBe("Updated Team OKR");
    });

    it("should delete team OKR", async () => {
      const createResult = await createTeamOKRCore(
        { team_id: TEST_TEAM_1_ID, objective: "Delete Team OKR" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const deleteResult = await deleteTeamOKRCore(createResult.data.id, testOwnerCtx, supabase);
      expect(deleteResult.ok).toBe(true);
    });

    it("should filter team OKRs by team membership", async () => {
      // Create OKR in team 1
      await createTeamOKRCore(
        { team_id: TEST_TEAM_1_ID, objective: "Team 1 OKR" },
        testOwnerCtx,
        supabase
      );

      // Create OKR in team 2
      await createTeamOKRCore(
        { team_id: TEST_TEAM_2_ID, objective: "Team 2 OKR" },
        testOwnerCtx,
        supabase
      );

      // Owner sees all
      const ownerResult = await getTeamOKRsCore(testOwnerCtx, supabase);
      expect(ownerResult.ok).toBe(true);
      if (!ownerResult.ok) return;
      expect(ownerResult.data.length).toBe(2);

      // Member only sees team 1
      const memberResult = await getTeamOKRsCore(testMemberCtx, supabase);
      expect(memberResult.ok).toBe(true);
      if (!memberResult.ok) return;
      expect(memberResult.data.length).toBe(1);
      expect(memberResult.data[0].objective).toBe("Team 1 OKR");
    });

    it("should prevent members from creating OKRs in other teams", async () => {
      const result = await createTeamOKRCore(
        { team_id: TEST_TEAM_2_ID, objective: "Unauthorized OKR" },
        testMemberCtx,
        supabase
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("authorized");
      }
    });

    it("should add key results to team OKR", async () => {
      const createResult = await createTeamOKRCore(
        { team_id: TEST_TEAM_1_ID, objective: "Team OKR with KRs" },
        testOwnerCtx,
        supabase
      );
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const krResult = await addTeamKeyResultCore(
        createResult.data.id,
        {
          title: "Ship 10 features",
          target_value: 10,
          unit: "features",
        },
        testOwnerCtx,
        supabase
      );

      expect(krResult.ok).toBe(true);
      if (!krResult.ok) return;

      expect(krResult.data.title).toBe("Ship 10 features");
      expect(krResult.data.target_value).toBe(10);
    });
  });

  describe("Key Results", () => {
    it("should update key result progress", async () => {
      // Create OKR and KR
      const okrResult = await createTeamOKRCore(
        { team_id: TEST_TEAM_1_ID, objective: "Progress Test OKR" },
        testOwnerCtx,
        supabase
      );
      expect(okrResult.ok).toBe(true);
      if (!okrResult.ok) return;

      const krResult = await addTeamKeyResultCore(
        okrResult.data.id,
        { title: "Progress KR", target_value: 100 },
        testOwnerCtx,
        supabase
      );
      expect(krResult.ok).toBe(true);
      if (!krResult.ok) return;

      // Update progress
      const updateResult = await updateKeyResultCore(
        "team",
        krResult.data.id,
        { current_value: 50 },
        testOwnerCtx,
        supabase
      );

      expect(updateResult.ok).toBe(true);
      if (!updateResult.ok) return;

      expect(updateResult.data.current_value).toBe(50);
    });

    it("should allow team members to update KR progress only", async () => {
      // Create OKR and KR as owner
      const okrResult = await createTeamOKRCore(
        { team_id: TEST_TEAM_1_ID, objective: "Member Update Test" },
        testOwnerCtx,
        supabase
      );
      expect(okrResult.ok).toBe(true);
      if (!okrResult.ok) return;

      const krResult = await addTeamKeyResultCore(
        okrResult.data.id,
        { title: "Member Progress KR", target_value: 100 },
        testOwnerCtx,
        supabase
      );
      expect(krResult.ok).toBe(true);
      if (!krResult.ok) return;

      // Member can update progress
      const progressUpdate = await updateKeyResultCore(
        "team",
        krResult.data.id,
        { current_value: 25 },
        testMemberCtx,
        supabase
      );
      expect(progressUpdate.ok).toBe(true);

      // Member cannot update other fields
      const detailUpdate = await updateKeyResultCore(
        "team",
        krResult.data.id,
        { title: "New Title", target_value: 200 },
        testMemberCtx,
        supabase
      );
      expect(detailUpdate.ok).toBe(false);
    });

    it("should delete key result", async () => {
      const okrResult = await createTeamOKRCore(
        { team_id: TEST_TEAM_1_ID, objective: "Delete KR Test" },
        testOwnerCtx,
        supabase
      );
      expect(okrResult.ok).toBe(true);
      if (!okrResult.ok) return;

      const krResult = await addTeamKeyResultCore(
        okrResult.data.id,
        { title: "Delete Me KR", target_value: 100 },
        testOwnerCtx,
        supabase
      );
      expect(krResult.ok).toBe(true);
      if (!krResult.ok) return;

      const deleteResult = await deleteKeyResultCore("team", krResult.data.id, testOwnerCtx, supabase);
      expect(deleteResult.ok).toBe(true);
    });
  });
});
