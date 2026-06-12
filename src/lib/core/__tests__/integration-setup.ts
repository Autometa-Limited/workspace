/**
 * Integration Test Setup
 *
 * Utilities for running integration tests against local Supabase.
 * Requires: `supabase start` to be running locally.
 *
 * IMPORTANT: This uses HARDCODED local Supabase URLs, NOT env variables.
 * This ensures:
 * - Integration tests always use local Supabase (port 54321)
 * - App development uses env variables (cloud or local based on .env.local)
 * - Tests never accidentally touch production/cloud data
 */

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { execSync } from "child_process";
import type { CoreContext } from "../types";

// HARDCODED local Supabase URLs - does NOT read from env variables
// This ensures tests always use local Supabase, separate from app development
// NOTE: Using port 54331 because 54321 conflicts with NordLayer VPN
const LOCAL_SUPABASE_URL = "http://127.0.0.1:54331";

// Default service role key for local Supabase (standard for all local instances)
const LOCAL_SERVICE_ROLE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";

// Test data identifiers (use UUIDs to avoid collisions)
export const TEST_ORG_ID = "00000000-0000-0000-0000-000000000001";
export const TEST_OWNER_ID = "00000000-0000-0000-0000-000000000002";
export const TEST_MEMBER_ID = "00000000-0000-0000-0000-000000000003";
export const TEST_TEAM_1_ID = "00000000-0000-0000-0000-000000000004";
export const TEST_TEAM_2_ID = "00000000-0000-0000-0000-000000000005";

/**
 * Check if local Supabase is running by testing HTTP connection
 * More reliable than 'supabase status' which may not be in PATH during tests
 */
export function isLocalSupabaseRunning(): boolean {
  try {
    // Try to connect to the Supabase API endpoint
    execSync(`curl -s -o /dev/null -w "%{http_code}" ${LOCAL_SUPABASE_URL}/rest/v1/ | grep -q "200\\|401"`, {
      stdio: "pipe",
      encoding: "utf-8",
      timeout: 2000,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Create a Supabase client for integration tests.
 * Uses service role key to bypass RLS.
 */
export function createTestClient(): SupabaseClient {
  return createClient(LOCAL_SUPABASE_URL, LOCAL_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Test contexts for integration tests
 */
export const testOwnerCtx: CoreContext = {
  orgId: TEST_ORG_ID,
  personId: TEST_OWNER_ID,
  role: "org_owner",
  teamIds: [TEST_TEAM_1_ID, TEST_TEAM_2_ID],
};

export const testMemberCtx: CoreContext = {
  orgId: TEST_ORG_ID,
  personId: TEST_MEMBER_ID,
  role: "member",
  teamIds: [TEST_TEAM_1_ID],
};

export const testMemberNoTeamCtx: CoreContext = {
  orgId: TEST_ORG_ID,
  personId: TEST_MEMBER_ID,
  role: "member",
  teamIds: [],
};

/**
 * Seed test organization and base data.
 * Call this in beforeAll() for integration tests.
 */
export async function seedTestData(supabase: SupabaseClient): Promise<void> {
  // Create test organization
  await supabase.from("organizations").upsert({
    id: TEST_ORG_ID,
    name: "Test Organization",
    slug: "test-org",
  });

  // Create test teams
  await supabase.from("teams").upsert([
    {
      id: TEST_TEAM_1_ID,
      org_id: TEST_ORG_ID,
      name: "Team One",
      slug: "team-one",
      type: "revenue_center",
      is_active: true,
    },
    {
      id: TEST_TEAM_2_ID,
      org_id: TEST_ORG_ID,
      name: "Team Two",
      slug: "team-two",
      type: "shared_service",
      is_active: true,
    },
  ]);

  // Create test people
  await supabase.from("people").upsert([
    {
      id: TEST_OWNER_ID,
      org_id: TEST_ORG_ID,
      name: "Test Owner",
      email: "owner@test.com",
      role: "org_owner",
      is_active: true,
    },
    {
      id: TEST_MEMBER_ID,
      org_id: TEST_ORG_ID,
      name: "Test Member",
      email: "member@test.com",
      role: "member",
      is_active: true,
    },
  ]);

  // Add member to team
  await supabase.from("person_teams").upsert({
    person_id: TEST_MEMBER_ID,
    team_id: TEST_TEAM_1_ID,
    allocation_percent: 100,
    is_primary: false,
  });
}

/**
 * Clean up test data.
 * Call this in afterAll() or afterEach() for test isolation.
 */
export async function cleanupTestData(supabase: SupabaseClient): Promise<void> {
  // Delete in reverse dependency order
  await supabase.from("activity_log").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("blockers").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("tasks").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("sprints").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("team_key_results").delete().match({});
  await supabase.from("team_okrs").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("company_key_results").delete().match({});
  await supabase.from("company_okrs").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("kpi_measurements").delete().match({});
  await supabase.from("kpis").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("standups").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("sprint_retro_items").delete().match({});
  await supabase.from("sprint_retros").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("periods").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("person_teams").delete().eq("person_id", TEST_MEMBER_ID);
  await supabase.from("people").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("teams").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("organizations").delete().eq("id", TEST_ORG_ID);
}

/**
 * Clean up only dynamic test data (tasks, sprints, etc.) while keeping base data.
 * Use this in afterEach() for faster test isolation.
 */
export async function cleanupDynamicData(supabase: SupabaseClient): Promise<void> {
  await supabase.from("activity_log").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("blockers").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("task_sprint_history").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("tasks").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("sprints").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("team_key_results").delete().match({});
  await supabase.from("team_okrs").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("company_key_results").delete().match({});
  await supabase.from("company_okrs").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("kpi_measurements").delete().match({});
  await supabase.from("kpis").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("standups").delete().eq("org_id", TEST_ORG_ID);
  await supabase.from("periods").delete().eq("org_id", TEST_ORG_ID);
}

/**
 * Skip integration tests if local Supabase is not running
 */
export function skipIfNoLocalSupabase(): void {
  if (!isLocalSupabaseRunning()) {
    console.warn("Skipping integration tests: Local Supabase not running. Run `supabase start` first.");
  }
}

/**
 * Generate a unique ID for test isolation
 */
export function uniqueId(prefix = "test"): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}
