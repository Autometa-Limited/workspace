/**
 * Test Fixtures Index
 *
 * Re-exports all fixture factories for easy importing.
 */

// Context fixtures
export {
  ownerCtx,
  memberCtx,
  memberMultiTeamCtx,
  memberNoTeamCtx,
  anonymousCtx,
  otherOrgCtx,
  createCtx,
  createOwnerCtx,
  createMemberCtx,
} from "./contexts";

// Task fixtures
export {
  createTask,
  createTasks,
  createTaskWithRelations,
  createTaskInStatus,
  createAssignedTask,
  createSprintTask,
  createTaskInTeam,
  resetTaskCounter,
} from "./tasks";

// Sprint fixtures
export {
  createSprint,
  createSprints,
  createSprintWithTeam,
  createSprintInStatus,
  createActiveSprint,
  resetSprintCounter,
} from "./sprints";

// Team & People fixtures
export {
  createTeam,
  createTeams,
  createInactiveTeam,
  createPerson,
  createPeople,
  createOwner,
  createInactivePerson,
  resetTeamCounter,
  resetPersonCounter,
} from "./teams";

/**
 * Reset all counters - call in beforeEach for clean test isolation
 */
export function resetAllCounters(): void {
  const { resetTaskCounter } = require("./tasks");
  const { resetSprintCounter } = require("./sprints");
  const { resetTeamCounter, resetPersonCounter } = require("./teams");

  resetTaskCounter();
  resetSprintCounter();
  resetTeamCounter();
  resetPersonCounter();
}
