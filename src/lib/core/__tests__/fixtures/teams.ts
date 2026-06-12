/**
 * Team Test Fixtures
 *
 * Factory functions for creating team and people test data.
 */

import type { Team } from "@/lib/types/teams";
import type { Person } from "@/lib/types/people";

let teamCounter = 0;
let personCounter = 0;

export function resetTeamCounter(): void {
  teamCounter = 0;
}

export function resetPersonCounter(): void {
  personCounter = 0;
}

/**
 * Create a basic team
 */
export function createTeam(overrides: Partial<Team> = {}): Team {
  teamCounter++;
  const now = new Date().toISOString();

  return {
    id: `team-${teamCounter}`,
    org_id: "org-test-123",
    name: `Test Team ${teamCounter}`,
    slug: `test-team-${teamCounter}`,
    type: "revenue_center",
    description: null,
    is_active: true,
    created_at: now,
    ...overrides,
  };
}

/**
 * Create a deactivated team
 */
export function createInactiveTeam(overrides: Partial<Team> = {}): Team {
  return createTeam({
    is_active: false,
    ...overrides,
  });
}

/**
 * Create multiple teams
 */
export function createTeams(
  count: number,
  overrides: Partial<Team> = {},
): Team[] {
  return Array.from({ length: count }, () => createTeam(overrides));
}

/**
 * Create a basic person
 */
export function createPerson(overrides: Partial<Person> = {}): Person {
  personCounter++;
  const now = new Date().toISOString();

  return {
    id: `person-${personCounter}`,
    org_id: "org-test-123",
    name: `Test Person ${personCounter}`,
    email: `person${personCounter}@test.com`,
    role: "member",
    is_active: true,
    is_on_leave: false,
    created_at: now,
    ...overrides,
  };
}

/**
 * Create an org owner
 */
export function createOwner(overrides: Partial<Person> = {}): Person {
  return createPerson({
    role: "org_owner",
    ...overrides,
  });
}

/**
 * Create a deactivated person
 */
export function createInactivePerson(overrides: Partial<Person> = {}): Person {
  return createPerson({
    is_active: false,
    ...overrides,
  });
}

/**
 * Create multiple people
 */
export function createPeople(
  count: number,
  overrides: Partial<Person> = {},
): Person[] {
  return Array.from({ length: count }, () => createPerson(overrides));
}
