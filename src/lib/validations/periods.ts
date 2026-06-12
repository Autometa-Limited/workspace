import { z } from "zod";

export const PeriodTypeSchema = z.enum([
  "annual",
  "quarter",
  "month",
  "custom",
  "ongoing",
]);

export const PeriodStatusSchema = z.enum(["active", "completed", "archived"]);

export const CreatePeriodSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name is too long"),
  type: PeriodTypeSchema,
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
  status: PeriodStatusSchema.default("active"),
  goals: z.string().max(2000, "Goals is too long").nullable().optional(),
  parent_period_id: z.string().uuid("Invalid parent period ID").nullable().optional(),
});

export const UpdatePeriodSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name is too long").optional(),
  type: PeriodTypeSchema.optional(),
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
  status: PeriodStatusSchema.optional(),
  goals: z.string().max(2000, "Goals is too long").nullable().optional(),
  parent_period_id: z.string().uuid("Invalid parent period ID").nullable().optional(),
});

export type CreatePeriodInput = z.infer<typeof CreatePeriodSchema>;
export type UpdatePeriodInput = z.infer<typeof UpdatePeriodSchema>;
