/**
 * Core Business Logic Types
 *
 * These types are shared between server actions and MCP tools
 * to ensure consistent business logic across all entry points.
 */

import { SupabaseClient } from "@supabase/supabase-js";

/**
 * Unified context for all core functions.
 * Works for both server actions (via getCurrentUser) and MCP (via UserContext)
 */
export interface CoreContext {
  orgId: string;
  personId: string | null;
  role: string;
  teamIds: string[];
}

/**
 * Result type for core functions.
 * Simple union that both server actions and MCP tools can easily adapt.
 */
export type CoreResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/**
 * Create a success result
 */
export function ok<T>(data: T): CoreResult<T> {
  return { ok: true, data };
}

/**
 * Create an error result
 */
export function err<T = never>(message: string): CoreResult<T> {
  return { ok: false, error: message };
}

/**
 * Type guard for success result
 */
export function isOk<T>(result: CoreResult<T>): result is { ok: true; data: T } {
  return result.ok === true;
}

/**
 * Type guard for error result
 */
export function isErr<T>(result: CoreResult<T>): result is { ok: false; error: string } {
  return result.ok === false;
}

/**
 * Standard signature for core functions
 */
export type CoreFunction<TArgs, TResult> = (
  args: TArgs,
  ctx: CoreContext,
  supabase: SupabaseClient
) => Promise<CoreResult<TResult>>;

/**
 * Standard signature for core functions without args
 */
export type CoreFunctionNoArgs<TResult> = (
  ctx: CoreContext,
  supabase: SupabaseClient
) => Promise<CoreResult<TResult>>;
