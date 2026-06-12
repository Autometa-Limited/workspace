/**
 * Test Context Fixtures
 *
 * Pre-configured CoreContext objects for testing different permission scenarios.
 */

import type { CoreContext } from "../../types";

/**
 * Organization owner context - full access to everything
 */
export const ownerCtx: CoreContext = {
  orgId: "org-test-123",
  personId: "person-owner-123",
  role: "org_owner",
  teamIds: ["team-1", "team-2", "team-3"],
};

/**
 * Regular member context - access to team-1 only
 */
export const memberCtx: CoreContext = {
  orgId: "org-test-123",
  personId: "person-member-123",
  role: "member",
  teamIds: ["team-1"],
};

/**
 * Member with multiple teams
 */
export const memberMultiTeamCtx: CoreContext = {
  orgId: "org-test-123",
  personId: "person-member-multi",
  role: "member",
  teamIds: ["team-1", "team-2"],
};

/**
 * Member with no team assignments
 */
export const memberNoTeamCtx: CoreContext = {
  orgId: "org-test-123",
  personId: "person-member-noteam",
  role: "member",
  teamIds: [],
};

/**
 * Context without personId (edge case)
 */
export const anonymousCtx: CoreContext = {
  orgId: "org-test-123",
  personId: null,
  role: "member",
  teamIds: [],
};

/**
 * Different organization context (for isolation tests)
 */
export const otherOrgCtx: CoreContext = {
  orgId: "org-other-456",
  personId: "person-other-org",
  role: "org_owner",
  teamIds: ["team-other"],
};

/**
 * Factory function to create custom contexts
 */
export function createCtx(overrides: Partial<CoreContext> = {}): CoreContext {
  return {
    orgId: "org-test-123",
    personId: "person-default",
    role: "member",
    teamIds: ["team-1"],
    ...overrides,
  };
}

/**
 * Create owner context with custom overrides
 */
export function createOwnerCtx(overrides: Partial<CoreContext> = {}): CoreContext {
  return {
    ...ownerCtx,
    ...overrides,
  };
}

/**
 * Create member context with custom overrides
 */
export function createMemberCtx(overrides: Partial<CoreContext> = {}): CoreContext {
  return {
    ...memberCtx,
    ...overrides,
  };
}
