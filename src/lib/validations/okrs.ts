import { z } from "zod";

// OKR status enum
export const OkrStatusSchema = z.enum([
  "draft",
  "active",
  "completed",
  "cancelled",
  "closed",
  "frozen",
]);

// Create Company OKR schema
export const CreateCompanyOkrSchema = z.object({
  objective: z
    .string()
    .min(1, "Objective is required")
    .max(300, "Objective is too long"),
  description: z
    .string()
    .max(1000, "Description is too long")
    .nullable()
    .optional(),
  owner_id: z.string().uuid("Invalid owner ID").nullable().optional(),
  period_id: z.string().uuid("Invalid period ID").nullable().optional(),
  status: OkrStatusSchema.default("draft"),
});

// Update Company OKR schema
export const UpdateCompanyOkrSchema = z.object({
  objective: z
    .string()
    .min(1, "Objective is required")
    .max(300, "Objective is too long")
    .optional(),
  description: z
    .string()
    .max(1000, "Description is too long")
    .nullable()
    .optional(),
  owner_id: z.string().uuid("Invalid owner ID").nullable().optional(),
  period_id: z.string().uuid("Invalid period ID").nullable().optional(),
  status: OkrStatusSchema.optional(),
  progress_percent: z.number().min(0).max(100).optional(),
});

// Create Team OKR schema
export const CreateTeamOkrSchema = z.object({
  objective: z
    .string()
    .min(1, "Objective is required")
    .max(300, "Objective is too long"),
  description: z
    .string()
    .max(1000, "Description is too long")
    .nullable()
    .optional(),
  team_id: z.string().uuid("Team is required"),
  owner_id: z.string().uuid("Invalid owner ID").nullable().optional(),
  period_id: z.string().uuid("Invalid period ID").nullable().optional(),
  parent_okr_id: z.string().uuid("Invalid parent OKR ID").nullable().optional(),
  status: OkrStatusSchema.default("draft"),
});

// Update Team OKR schema
export const UpdateTeamOkrSchema = z.object({
  objective: z
    .string()
    .min(1, "Objective is required")
    .max(300, "Objective is too long")
    .optional(),
  description: z
    .string()
    .max(1000, "Description is too long")
    .nullable()
    .optional(),
  team_id: z.string().uuid("Invalid team ID").optional(),
  owner_id: z.string().uuid("Invalid owner ID").nullable().optional(),
  period_id: z.string().uuid("Invalid period ID").nullable().optional(),
  parent_okr_id: z.string().uuid("Invalid parent OKR ID").nullable().optional(),
  status: OkrStatusSchema.optional(),
  progress_percent: z.number().min(0).max(100).optional(),
});

// Add Key Result schema
export const AddKeyResultSchema = z.object({
  title: z.string().min(1, "Title is required").max(300, "Title is too long"),
  notes: z.string().max(2000, "Notes is too long").nullable().optional(),
  target_value: z.number({ message: "Target value is required" }),
  start_value: z.number().default(0),
  current_value: z.number().default(0),
  unit: z.string().max(20, "Unit is too long").nullable().optional(),
  owner_id: z.string().uuid("Invalid owner ID").nullable().optional(),
  due_date: z.string().nullable().optional(),
  period_id: z.string().uuid("Invalid period ID").nullable().optional(),
});

// Update Key Result schema
export const UpdateKeyResultSchema = z.object({
  title: z
    .string()
    .min(1, "Title is required")
    .max(300, "Title is too long")
    .optional(),
  notes: z.string().max(2000, "Notes is too long").nullable().optional(),
  target_value: z.number().optional(),
  start_value: z.number().optional(),
  current_value: z.number().optional(),
  unit: z.string().max(20, "Unit is too long").nullable().optional(),
  owner_id: z.string().uuid("Invalid owner ID").nullable().optional(),
  due_date: z.string().nullable().optional(),
  period_id: z.string().uuid("Invalid period ID").nullable().optional(),
  status: z
    .enum(["not_started", "in_progress", "at_risk", "completed"])
    .optional(),
});

// Close OKR schema
export const CloseOKRSchema = z.object({
  closing_remarks: z
    .string()
    .max(2000, "Remarks are too long")
    .nullable()
    .optional(),
});

// Export types
export type CreateCompanyOkrInput = z.infer<typeof CreateCompanyOkrSchema>;
export type UpdateCompanyOkrInput = z.infer<typeof UpdateCompanyOkrSchema>;
export type CreateTeamOkrInput = z.infer<typeof CreateTeamOkrSchema>;
export type UpdateTeamOkrInput = z.infer<typeof UpdateTeamOkrSchema>;
export type AddKeyResultInput = z.infer<typeof AddKeyResultSchema>;
export type UpdateKeyResultInput = z.infer<typeof UpdateKeyResultSchema>;
export type CloseOkrInput = z.infer<typeof CloseOKRSchema>;
