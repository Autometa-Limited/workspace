import { z } from "zod";

export const RetroColumnSchema = z.enum([
  "what_went_well",
  "what_didnt_go_well",
  "action_items",
]);

export const CreateRetroSchema = z.object({
  sprint_id: z.string().uuid("Invalid sprint ID"),
  team_id: z.string().uuid("Invalid team ID"),
  facilitator_id: z.string().uuid("Invalid facilitator ID").nullable().optional(),
});

export const UpdateRetroSchema = z.object({
  what_went_well: z.array(z.string()).optional(),
  what_didnt_go_well: z.array(z.string()).optional(),
  action_items: z.array(z.string()).optional(),
  lead_accuracy_score: z.number().min(1).max(5).nullable().optional(),
  team_health_score: z.number().min(1).max(5).nullable().optional(),
  facilitator_id: z.string().uuid("Invalid facilitator ID").nullable().optional(),
  participants: z.array(z.string().uuid()).optional(),
});

export const AddRetroItemSchema = z.object({
  column: RetroColumnSchema,
  item: z.string().min(1, "Item is required").max(500, "Item is too long"),
});

export const UpdateRetroItemSchema = z.object({
  column: RetroColumnSchema,
  index: z.number().min(0),
  newText: z.string().min(1, "Item is required").max(500, "Item is too long"),
});

export const RemoveRetroItemSchema = z.object({
  column: RetroColumnSchema,
  index: z.number().min(0),
});

export const UpdateRetroScoresSchema = z.object({
  lead_accuracy_score: z.number().min(1).max(5).nullable().optional(),
  team_health_score: z.number().min(1).max(5).nullable().optional(),
});

export type CreateRetroInput = z.infer<typeof CreateRetroSchema>;
export type UpdateRetroInput = z.infer<typeof UpdateRetroSchema>;
export type AddRetroItemInput = z.infer<typeof AddRetroItemSchema>;
export type UpdateRetroItemInput = z.infer<typeof UpdateRetroItemSchema>;
export type RemoveRetroItemInput = z.infer<typeof RemoveRetroItemSchema>;
export type UpdateRetroScoresInput = z.infer<typeof UpdateRetroScoresSchema>;
