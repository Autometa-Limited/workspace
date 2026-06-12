/**
 * Unified action result types for consistent error handling across server actions.
 *
 * Usage:
 * - For mutations (create/update/delete): return ActionResult<T>
 * - For reads that can fail: return T | null
 * - For reads that return lists: return T[] (empty array on error)
 */

/**
 * Result type for mutations that return data on success
 */
export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string };

/**
 * Result type for mutations that don't return data
 */
export type ActionSuccess =
  | { success: true }
  | { success: false; error: string };

/**
 * Helper to create success result
 */
export function success<T>(data: T): ActionResult<T> {
  return { success: true, data };
}

/**
 * Helper to create success result without data
 */
export function successVoid(): ActionSuccess {
  return { success: true };
}

/**
 * Helper to create error result
 */
export function error<T = void>(message: string): ActionResult<T> {
  return { success: false, error: message };
}

/**
 * Type guard to check if result is successful
 */
export function isSuccess<T>(result: ActionResult<T>): result is { success: true; data: T } {
  return result.success === true;
}

/**
 * Type guard to check if result is an error
 */
export function isError<T>(result: ActionResult<T>): result is { success: false; error: string } {
  return result.success === false;
}

/**
 * Common Postgres error codes and their user-friendly messages
 */
export const POSTGRES_ERROR_MESSAGES: Record<string, string> = {
  "23505": "This record already exists",
  "23503": "Cannot delete: this record is referenced by other data",
  "PGRST116": "Record not found",
};

/**
 * Convert Postgres error to user-friendly message
 */
export function getPostgresErrorMessage(code: string, fallback: string): string {
  return POSTGRES_ERROR_MESSAGES[code] || fallback;
}
