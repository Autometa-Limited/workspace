"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { getEffectiveOrgId } from "./organizations";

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
  actor: {
    id: string;
    name: string;
    avatar_url: string | null;
  } | null;
}

export interface GetActivityOptions {
  limit?: number;
  entityType?: string;
  entityId?: string;
  actorId?: string;
  action?: "INSERT" | "UPDATE" | "DELETE";
}

/**
 * Get activity log entries for the current organization
 */
export async function getActivityLog(
  options: GetActivityOptions = {}
): Promise<ActivityLogEntry[]> {
  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();

  if (!orgId) return [];

  let query = supabase
    .from("activity_log")
    .select(`
      id,
      org_id,
      actor_id,
      action,
      entity_type,
      entity_id,
      old_value,
      new_value,
      metadata,
      created_at,
      actor:people!activity_log_actor_id_fkey(id, name, avatar_url)
    `)
    .eq("org_id", orgId)
    .order("created_at", { ascending: false });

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

  query = query.limit(options.limit || 100);

  const { data, error } = await query;

  if (error) {
    console.error("Error fetching activity log:", error);
    return [];
  }

  return (data || []).map((entry) => ({
    ...entry,
    actor: entry.actor
      ? Array.isArray(entry.actor)
        ? entry.actor[0]
        : entry.actor
      : null,
  })) as ActivityLogEntry[];
}

/**
 * Get unique entity types from activity log
 */
export async function getActivityEntityTypes(): Promise<string[]> {
  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();

  if (!orgId) return [];

  const { data } = await supabase
    .from("activity_log")
    .select("entity_type")
    .eq("org_id", orgId);

  if (!data) return [];

  const types = [...new Set(data.map((d) => d.entity_type))];
  return types.sort();
}

/**
 * Get people who have activity in the log
 */
export async function getActivityActors(): Promise<{ id: string; name: string }[]> {
  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();

  if (!orgId) return [];

  const { data } = await supabase
    .from("activity_log")
    .select("actor:people!activity_log_actor_id_fkey(id, name)")
    .eq("org_id", orgId)
    .not("actor_id", "is", null);

  if (!data) return [];

  const actorsMap = new Map<string, string>();
  for (const entry of data) {
    const actor = Array.isArray(entry.actor) ? entry.actor[0] : entry.actor;
    if (actor?.id && actor?.name) {
      actorsMap.set(actor.id, actor.name);
    }
  }

  return Array.from(actorsMap.entries())
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

