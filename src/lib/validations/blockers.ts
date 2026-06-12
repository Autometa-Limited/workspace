import { z } from "zod";

// Blocker status and priority enums
export const BlockerStatusSchema = z.enum([
  "open",
  "in_progress",
  "resolved",
  "cancelled",
]);

export const BlockerPrioritySchema = z.enum([
  "critical",
  "high",
  "medium",
  "low",
]);

// Create blocker schema
export const CreateBlockerSchema = z.object({
  title: z.string().min(1, "Title is required").max(200, "Title is too long"),
  description: z.string().max(2000, "Description is too long").nullable().optional(),
  status: BlockerStatusSchema.default("open"),
  priority: BlockerPrioritySchema.default("medium"),
  owner_id: z.string().uuid("Invalid owner ID").nullable().optional(),
  blocked_team_id: z.string().uuid("Invalid team ID").nullable().optional(),
  blocking_team_id: z.string().uuid("Invalid team ID").nullable().optional(),
  blocking_person_id: z.string().uuid("Invalid person ID").nullable().optional(),
  impacted_company_okr_id: z.string().uuid("Invalid OKR ID").nullable().optional(),
  impacted_team_okr_id: z.string().uuid("Invalid OKR ID").nullable().optional(),
  impacted_company_kr_id: z.string().uuid("Invalid KR ID").nullable().optional(),
  impacted_team_kr_id: z.string().uuid("Invalid KR ID").nullable().optional(),
  target_resolution_date: z.string().nullable().optional(),
  // Task that originated this blocker (from standup)
  task_id: z.string().uuid("Invalid task ID").nullable().optional(),
});

// Update blocker schema
export const UpdateBlockerSchema = z.object({
  title: z.string().min(1, "Title is required").max(200, "Title is too long").optional(),
  description: z.string().max(2000, "Description is too long").nullable().optional(),
  status: BlockerStatusSchema.optional(),
  priority: BlockerPrioritySchema.optional(),
  owner_id: z.string().uuid("Invalid owner ID").nullable().optional(),
  blocked_team_id: z.string().uuid("Invalid team ID").nullable().optional(),
  blocking_team_id: z.string().uuid("Invalid team ID").nullable().optional(),
  blocking_person_id: z.string().uuid("Invalid person ID").nullable().optional(),
  impacted_company_okr_id: z.string().uuid("Invalid OKR ID").nullable().optional(),
  impacted_team_okr_id: z.string().uuid("Invalid OKR ID").nullable().optional(),
  impacted_company_kr_id: z.string().uuid("Invalid KR ID").nullable().optional(),
  impacted_team_kr_id: z.string().uuid("Invalid KR ID").nullable().optional(),
  target_resolution_date: z.string().nullable().optional(),
  resolution_notes: z.string().max(2000, "Resolution notes too long").nullable().optional(),
});

// Update blocker status schema (simple)
export const UpdateBlockerStatusSchema = z.object({
  status: BlockerStatusSchema,
  resolution_notes: z.string().max(2000, "Resolution notes too long").nullable().optional(),
});

// Export types
export type CreateBlockerInput = z.infer<typeof CreateBlockerSchema>;
export type UpdateBlockerInput = z.infer<typeof UpdateBlockerSchema>;
export type UpdateBlockerStatusInput = z.infer<typeof UpdateBlockerStatusSchema>;
