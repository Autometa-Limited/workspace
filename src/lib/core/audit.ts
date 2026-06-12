/**
 * Core Audit Logging
 *
 * Provides audit logging functions for all mutations.
 * Used internally by core mutation functions to log all changes.
 */

import { SupabaseClient } from "@supabase/supabase-js";
import type { CoreContext, CoreResult } from "./types";
import { ok, err } from "./types";
import { isOwner, getTeamFilter } from "./helpers/team-filtering";

/**
 * Audit context extracted from CoreContext
 */
export interface AuditContext {
  orgId: string;
  actorId: string | null;
}

/**
 * Extract audit context from core context
 */
export function toAuditContext(ctx: CoreContext): AuditContext {
  return {
    orgId: ctx.orgId,
    actorId: ctx.personId,
  };
}

/**
 * Log a create action to the activity log
 */
export async function logCreate(
  entityType: string,
  entity: { id: string; [key: string]: unknown },
  ctx: AuditContext,
  supabase: SupabaseClient
): Promise<void> {
  try {
    await supabase.from("activity_log").insert({
      org_id: ctx.orgId,
      actor_id: ctx.actorId,
      action: "INSERT",
      entity_type: entityType,
      entity_id: entity.id,
      new_value: entity,
    });
  } catch (e) {
    // Don't fail the main operation if logging fails
    console.error("Failed to log create activity:", e);
  }
}

/**
 * Log an update action to the activity log
 */
export async function logUpdate(
  entityType: string,
  entityId: string,
  oldValue: Record<string, unknown>,
  newValue: Record<string, unknown>,
  ctx: AuditContext,
  supabase: SupabaseClient
): Promise<void> {
  try {
    await supabase.from("activity_log").insert({
      org_id: ctx.orgId,
      actor_id: ctx.actorId,
      action: "UPDATE",
      entity_type: entityType,
      entity_id: entityId,
      old_value: oldValue,
      new_value: newValue,
    });
  } catch (e) {
    console.error("Failed to log update activity:", e);
  }
}

/**
 * Log a delete action to the activity log
 */
export async function logDelete(
  entityType: string,
  entity: { id: string; [key: string]: unknown },
  ctx: AuditContext,
  supabase: SupabaseClient
): Promise<void> {
  try {
    await supabase.from("activity_log").insert({
      org_id: ctx.orgId,
      actor_id: ctx.actorId,
      action: "DELETE",
      entity_type: entityType,
      entity_id: entity.id,
      old_value: entity,
    });
  } catch (e) {
    console.error("Failed to log delete activity:", e);
  }
}

/**
 * Activity log entry type
 */
export interface ActivityLogEntry {
  id: string;
  org_id: string;
  actor_id: string | null;
  action: "INSERT" | "UPDATE" | "DELETE";
  entity_type: string;
  entity_id: string;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  actor?: {
    id: string;
    name: string;
  } | null;
}

/**
 * Options for listing activity log
 */
export interface ListActivityLogOptions {
  entityType?: string;
  entityId?: string;
  actorId?: string;
  action?: "INSERT" | "UPDATE" | "DELETE";
  limit?: number;
  offset?: number;
}

/**
 * Get activity log entries
 */
export async function getActivityLogCore(
  ctx: CoreContext,
  supabase: SupabaseClient,
  options: ListActivityLogOptions = {}
): Promise<CoreResult<ActivityLogEntry[]>> {
  // Only org owners can view activity log
  if (!isOwner(ctx)) {
    return err("Only organization owners can view the activity log");
  }

  let query = supabase
    .from("activity_log")
    .select(`
      *,
      actor:people(id, name)
    `)
    .eq("org_id", ctx.orgId)
    .order("created_at", { ascending: false });

  // Apply filters
  if (options.entityType) {
    query = query.eq("entity_type", options.entityType);
  }
  if (options.entityId) {
    query = query.eq("entity_id", options.entityId);
  }
  if (options.actorId) {
    query = query.eq("actor_id", options.actorId);
  }
  if (options.action) {
    query = query.eq("action", options.action);
  }

  // Apply pagination
  const limit = options.limit || 50;
  const offset = options.offset || 0;
  query = query.range(offset, offset + limit - 1);

  const { data, error } = await query;

  if (error) {
    console.error("Error fetching activity log:", error);
    return err("Failed to fetch activity log");
  }

  // Normalize actor field
  const entries: ActivityLogEntry[] = (data || []).map((entry) => ({
    ...entry,
    actor: Array.isArray(entry.actor) ? entry.actor[0] : entry.actor,
  }));

  return ok(entries);
}

/**
 * Get activity history for a specific entity
 */
export async function getEntityHistoryCore(
  entityType: string,
  entityId: string,
  ctx: CoreContext,
  supabase: SupabaseClient
): Promise<CoreResult<ActivityLogEntry[]>> {
  // Only org owners can view entity history
  if (!isOwner(ctx)) {
    return err("Only organization owners can view entity history");
  }

  const { data, error } = await supabase
    .from("activity_log")
    .select(`
      *,
      actor:people(id, name)
    `)
    .eq("org_id", ctx.orgId)
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching entity history:", error);
    return err("Failed to fetch entity history");
  }

  // Normalize actor field
  const entries: ActivityLogEntry[] = (data || []).map((entry) => ({
    ...entry,
    actor: Array.isArray(entry.actor) ? entry.actor[0] : entry.actor,
  }));

  return ok(entries);
}
