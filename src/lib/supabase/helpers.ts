/**
 * Shared Supabase helper functions to reduce boilerplate in server actions
 */

import { createClient, createAdminClient } from "./server";

export interface AuthenticatedPerson {
  id: string;
  org_id: string;
}

export interface AuthError {
  error: string;
}

/**
 * Get the currently authenticated user's person record
 * Returns person id and org_id, or an error message
 */
export async function getAuthenticatedPerson(): Promise<AuthenticatedPerson | AuthError> {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { error: "Not authenticated" };
  }

  const { data: person, error } = await supabase
    .from("people")
    .select("id, org_id")
    .eq("auth_user_id", user.id)
    .single();

  if (error || !person) {
    return { error: "No person record found" };
  }

  return person;
}

/**
 * Check if the result is an error
 */
export function isAuthError(result: AuthenticatedPerson | AuthError): result is AuthError {
  return "error" in result;
}

/**
 * Extract the first item from a Supabase relation that might be an array
 * Supabase sometimes returns relations as arrays, sometimes as single objects
 */
export function extractFirst<T>(value: T | T[] | null | undefined): T | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

/**
 * Safely get a relation value with type assertion
 * Handles the case where Supabase returns arrays or single objects
 */
export function getRelation<T extends Record<string, unknown>>(
  value: unknown
): T | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    return (value[0] as T) ?? null;
  }
  return value as T;
}

/**
 * Create an admin client with org scope for read operations
 * Returns the client and org_id, handling the common boilerplate
 */
export async function getOrgScopedAdmin(
  orgIdOverride?: string
): Promise<{ supabase: Awaited<ReturnType<typeof createAdminClient>>; orgId: string } | { error: string }> {
  const supabase = await createAdminClient();

  // If override provided, use it
  if (orgIdOverride) {
    return { supabase, orgId: orgIdOverride };
  }

  // Otherwise get from current user
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) {
    return { error: "Not authenticated" };
  }

  const { data: person } = await supabase
    .from("people")
    .select("org_id")
    .eq("auth_user_id", user.id)
    .single();

  if (!person?.org_id) {
    return { error: "No organization found" };
  }

  return { supabase, orgId: person.org_id };
}

/**
 * Check if org scoped result is an error
 */
export function isOrgScopedError(
  result: { supabase: unknown; orgId: string } | { error: string }
): result is { error: string } {
  return "error" in result;
}
