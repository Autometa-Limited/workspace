/**
 * Sprint Test Fixtures
 *
 * Factory functions for creating sprint test data.
 */

import type { Sprint } from "@/lib/types/sprints";

let sprintCounter = 0;

export function resetSprintCounter(): void {
  sprintCounter = 0;
}

/**
 * Create a basic sprint with sensible defaults
 */
export function createSprint(overrides: Partial<Sprint> = {}): Sprint {
  sprintCounter++;
  const now = new Date().toISOString();

  return {
    id: `sprint-${sprintCounter}`,
    org_id: "org-test-123",
    team_id: "team-1",
    name: `Sprint ${sprintCounter}`,
    number: sprintCounter,
    status: "planning",
    start_date: "2026-01-01",
    end_date: "2026-01-14",
    goals: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

/**
 * Create sprint with team relation
 */
export function createSprintWithTeam(
  overrides: Partial<Sprint> & { team?: { id: string; name: string; slug: string } } = {}
): Sprint & { team: { id: string; name: string; slug: string } } {
  const sprint = createSprint(overrides);
  return {
    ...sprint,
    team: overrides.team ?? {
      id: sprint.team_id,
      name: "Test Team",
      slug: "test-team",
    },
  };
}

/**
 * Create sprint in specific status
 */
export function createSprintInStatus(
  status: "planning" | "active" | "completed" | "cancelled",
  overrides: Partial<Sprint> = {}
): Sprint {
  return createSprint({
    status,
    ...overrides,
  });
}

/**
 * Create active sprint for a team
 */
export function createActiveSprint(teamId: string, overrides: Partial<Sprint> = {}): Sprint {
  return createSprint({
    team_id: teamId,
    status: "active",
    ...overrides,
  });
}

/**
 * Create multiple sprints
 */
export function createSprints(count: number, overrides: Partial<Sprint> = {}): Sprint[] {
  return Array.from({ length: count }, () => createSprint(overrides));
}
