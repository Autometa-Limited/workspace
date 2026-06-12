import type { Database } from "./database";

export type TaskRole = Database["public"]["Tables"]["task_roles"]["Row"];

export interface TaskRoleWithPerson extends TaskRole {
  person: { id: string; name: string } | null;
}

export interface Hat {
  key: string;
  label: string;
}

/**
 * Built-in "hats" a person can wear on a feature/feature-set. `role` is stored
 * as free TEXT in task_roles, so orgs can add/rename hats without a migration.
 * This is just the DEFAULT set — an org (or team) can override it via
 * settings.hats / settings.teamHats; see orgHats()/teamHatsList() in
 * lib/types/organizations.ts. `key` is the stable token persisted in
 * task_roles.role; `label` is display-only and safe to rename.
 */
export const DEFAULT_HATS: Hat[] = [
  { key: "product_owner", label: "Product Owner" },
  { key: "problem_solver", label: "Problem Solver" },
  { key: "ai_buddy", label: "AI Buddy" },
  { key: "coding_agent", label: "Coding Agent" },
  { key: "qa", label: "Manual QA / Reviewer" },
  { key: "release_approver", label: "Release Approver" },
];

/** @deprecated use DEFAULT_HATS (or the org-resolved list). Kept for callers
 * that only need the built-in registry (e.g. dashboard role discovery). */
export const HATS = DEFAULT_HATS;

/** Resolve a hat key to its label within a given list (defaults to built-ins). */
export function hatLabel(key: string, hats: Hat[] = DEFAULT_HATS): string {
  return hats.find((h) => h.key === key)?.label ?? key;
}

/**
 * Stable key from a label for a NEW hat: lowercase, non-alphanumerics → "_".
 * Existing hats keep their original key (rename the label freely). `taken`
 * de-dupes against keys already in the list.
 */
export function slugifyHatKey(label: string, taken: string[] = []): string {
  const base =
    label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "hat";
  if (!taken.includes(base)) return base;
  let i = 2;
  while (taken.includes(`${base}_${i}`)) i++;
  return `${base}_${i}`;
}
