import { z } from "zod";

// Task status and priority enums
export const TaskStatusSchema = z.enum([
  "backlog",
  "todo",
  "in_progress",
  "blocked",
  "in_review",
  "done",
  "cancelled",
]);

export const TaskPrioritySchema = z.enum(["p0", "p1", "p2", "p3"]);

export const TaskLinkTypeSchema = z.enum([
  "blocks",
  "is_blocked_by",
  "relates_to",
  "duplicates",
  "is_duplicated_by",
  "causes",
  "is_caused_by",
  "parent_of",
  "child_of",
]);

// Create task schema
export const CreateTaskSchema = z.object({
  title: z.string().min(1, "Title is required").max(200, "Title is too long"),
  description: z
    .string()
    .max(2000, "Description is too long")
    .nullable()
    .optional(),
  status: TaskStatusSchema.default("backlog"),
  priority: TaskPrioritySchema.default("p2"),
  team_id: z.string().uuid("Invalid team ID").optional(),
  assignee_id: z.string().uuid("Invalid assignee ID").nullable().optional(),
  sprint_id: z.string().uuid("Invalid sprint ID").nullable().optional(),
  team_kr_id: z.string().uuid("Invalid key result ID").nullable().optional(),
  company_kr_id: z
    .string()
    .uuid("Invalid company key result ID")
    .nullable()
    .optional(),
  parent_task_id: z
    .string()
    .uuid("Invalid parent task ID")
    .nullable()
    .optional(),
  due_date: z.string().nullable().optional(),
  start_date: z.string().nullable().optional(),
  estimated_hours: z.number().min(0).nullable().optional(),
  story_points: z.number().min(0).nullable().optional(),
  tags: z.array(z.string()).nullable().optional(),
});

// Update task schema (all fields optional except id)
export const UpdateTaskSchema = z.object({
  title: z
    .string()
    .min(1, "Title is required")
    .max(200, "Title is too long")
    .optional(),
  description: z
    .string()
    .max(2000, "Description is too long")
    .nullable()
    .optional(),
  status: TaskStatusSchema.optional(),
  priority: TaskPrioritySchema.optional(),
  team_id: z.string().uuid("Invalid team ID").optional(),
  assignee_id: z.string().uuid("Invalid assignee ID").nullable().optional(),
  sprint_id: z.string().uuid("Invalid sprint ID").nullable().optional(),
  team_kr_id: z.string().uuid("Invalid key result ID").nullable().optional(),
  company_kr_id: z
    .string()
    .uuid("Invalid company key result ID")
    .nullable()
    .optional(),
  parent_task_id: z
    .string()
    .uuid("Invalid parent task ID")
    .nullable()
    .optional(),
  due_date: z.string().nullable().optional(),
  start_date: z.string().nullable().optional(),
  estimated_hours: z.number().min(0).nullable().optional(),
  actual_hours: z.number().min(0).nullable().optional(),
  story_points: z.number().min(0).nullable().optional(),
  tags: z.array(z.string()).nullable().optional(),
});

// Update task status schema (simple)
export const UpdateTaskStatusSchema = z.object({
  status: TaskStatusSchema,
});

// Task link schemas
export const CreateTaskLinkSchema = z.object({
  source_task_id: z.string().uuid("Invalid source task ID"),
  target_task_id: z.string().uuid("Invalid target task ID"),
  link_type: TaskLinkTypeSchema,
});

export const DeleteTaskLinkSchema = z.object({
  id: z.string().uuid("Invalid task link ID"),
});

// Task reference schemas
export const CreateTaskReferenceSchema = z.object({
  task_id: z.string().uuid("Invalid task ID"),
  type: z.string().min(1, "Type is required").max(50, "Type is too long"),
  url: z.string().url("Invalid URL").max(2000, "URL is too long"),
  title: z.string().max(200, "Title is too long").nullable().optional(),
});

export const DeleteTaskReferenceSchema = z.object({
  id: z.string().uuid("Invalid task reference ID"),
});

// Export types
export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;
export type UpdateTaskInput = z.infer<typeof UpdateTaskSchema>;
export type UpdateTaskStatusInput = z.infer<typeof UpdateTaskStatusSchema>;
export type CreateTaskLinkInput = z.infer<typeof CreateTaskLinkSchema>;
export type DeleteTaskLinkInput = z.infer<typeof DeleteTaskLinkSchema>;
export type CreateTaskReferenceInput = z.infer<
  typeof CreateTaskReferenceSchema
>;
export type DeleteTaskReferenceInput = z.infer<
  typeof DeleteTaskReferenceSchema
>;
