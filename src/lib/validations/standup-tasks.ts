import { z } from "zod";
import { TaskStatusSchema } from "./tasks";

// Blocker priority schema
export const BlockerPrioritySchema = z.enum(["critical", "high", "medium", "low"]);

// Single standup task input
export const StandupTaskInputSchema = z.object({
  task_id: z.string().uuid("Invalid task ID"),
  worked_yesterday: z.boolean().default(false),
  working_today: z.boolean().default(false),
  comment: z.string().max(1000, "Comment is too long").nullable().optional(),
  new_status: TaskStatusSchema.nullable().optional(),
  // Blocker fields (required if new_status is 'blocked')
  blocker_title: z.string().max(200, "Blocker title is too long").optional(),
  blocker_description: z.string().max(2000, "Blocker description is too long").nullable().optional(),
  blocker_priority: BlockerPrioritySchema.default("medium").optional(),
}).refine(
  (data) => {
    // If marking as blocked, blocker_title is required
    if (data.new_status === "blocked" && !data.blocker_title) {
      return false;
    }
    return true;
  },
  { message: "Blocker title is required when marking task as blocked", path: ["blocker_title"] }
);

// Standalone blocker input (not tied to a task)
export const StandaloneBlockerInputSchema = z.object({
  title: z.string().min(1, "Title is required").max(200, "Title is too long"),
  description: z.string().max(2000, "Description is too long").nullable().optional(),
  priority: BlockerPrioritySchema.default("medium"),
});

// KPI measurement input for standups
export const StandupKpiInputSchema = z.object({
  kpi_id: z.string().uuid("Invalid KPI ID"),
  value: z.number({ message: "Value is required" }),
  notes: z.string().max(500, "Notes are too long").nullable().optional(),
});

// Create standup with tasks
export const CreateStandupWithTasksSchema = z.object({
  // Traditional text fields (now optional supplementary)
  yesterday: z.string().max(2000, "Yesterday is too long").nullable().optional(),
  today: z.string().max(2000, "Today is too long").nullable().optional(),
  notes: z.string().max(2000, "Notes is too long").nullable().optional(),
  mood: z.number().min(1).max(5).nullable().optional(),
  date: z.string().optional(),
  // Linked tasks
  tasks: z.array(StandupTaskInputSchema).optional(),
  // Standalone blockers (not task-related)
  new_blockers: z.array(StandaloneBlockerInputSchema).optional(),
  // KPI measurements
  kpi_measurements: z.array(StandupKpiInputSchema).optional(),
});

// Export types
export type StandupTaskInputType = z.infer<typeof StandupTaskInputSchema>;
export type StandaloneBlockerInputType = z.infer<typeof StandaloneBlockerInputSchema>;
export type StandupKpiInputType = z.infer<typeof StandupKpiInputSchema>;
export type CreateStandupWithTasksInput = z.infer<typeof CreateStandupWithTasksSchema>;
