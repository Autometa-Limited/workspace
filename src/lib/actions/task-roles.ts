"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { getEffectiveOrgId } from "./organizations";
import { revalidatePath } from "next/cache";
import type { TaskRoleWithPerson } from "@/lib/types/task-roles";

/** All hats (role-holders) on a task, with the person joined in. */
export async function getTaskRoles(
  taskId: string,
): Promise<TaskRoleWithPerson[]> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("task_roles")
    .select("*, person:people(id, name)")
    .eq("task_id", taskId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Error fetching task roles:", error);
    return [];
  }
  return (data || []) as unknown as TaskRoleWithPerson[];
}

/** Assign a hat to a person on a task. Idempotent via the UNIQUE constraint. */
export async function addTaskRole(
  taskId: string,
  personId: string,
  role: string,
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createAdminClient();
  const orgId = await getEffectiveOrgId();
  if (!orgId) return { success: false, error: "No organization in context" };

  const { error } = await supabase.from("task_roles").insert({
    org_id: orgId,
    task_id: taskId,
    person_id: personId,
    role,
  });

  if (error) {
    // Unique violation = already assigned; treat as success.
    if (error.code === "23505") {
      return { success: true };
    }
    console.error("Error adding task role:", error);
    return { success: false, error: error.message };
  }

  revalidatePath("/", "layout");
  return { success: true };
}

/** Remove a single hat assignment by its row id. */
export async function removeTaskRole(
  id: string,
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createAdminClient();
  const { error } = await supabase.from("task_roles").delete().eq("id", id);

  if (error) {
    console.error("Error removing task role:", error);
    return { success: false, error: error.message };
  }

  revalidatePath("/", "layout");
  return { success: true };
}
