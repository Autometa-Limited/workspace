import { z } from "zod";

// KPI enums
export const KpiFrequencySchema = z.enum([
  "daily",
  "weekly",
  "monthly",
  "quarterly",
]);

export const KpiDirectionSchema = z.enum([
  "higher_is_better",
  "lower_is_better",
  "target_is_best",
]);

export const KpiSourceSchema = z.enum([
  "manual",
  "calculated",
  "integration",
]);

// Create KPI schema
export const CreateKpiSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name is too long"),
  description: z.string().max(500, "Description is too long").nullable().optional(),
  team_id: z.string().uuid("Invalid team ID").nullable().optional(),
  owner_id: z.string().uuid("Invalid owner ID").nullable().optional(),
  target_value: z.number({ message: "Target value is required" }),
  unit: z.string().max(20, "Unit is too long").nullable().optional(),
  frequency: KpiFrequencySchema.default("monthly"),
  direction: KpiDirectionSchema.default("higher_is_better"),
  source: KpiSourceSchema.default("manual"),
  calculation_key: z.string().nullable().optional(),
  integration_type: z.string().nullable().optional(),
  integration_config: z.record(z.string(), z.unknown()).nullable().optional(),
  is_active: z.boolean().default(true),
});

// Update KPI schema
export const UpdateKpiSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name is too long").optional(),
  description: z.string().max(500, "Description is too long").nullable().optional(),
  team_id: z.string().uuid("Invalid team ID").nullable().optional(),
  owner_id: z.string().uuid("Invalid owner ID").nullable().optional(),
  target_value: z.number().optional(),
  unit: z.string().max(20, "Unit is too long").nullable().optional(),
  frequency: KpiFrequencySchema.optional(),
  direction: KpiDirectionSchema.optional(),
  source: KpiSourceSchema.optional(),
  calculation_key: z.string().nullable().optional(),
  integration_type: z.string().nullable().optional(),
  integration_config: z.record(z.string(), z.unknown()).nullable().optional(),
  is_active: z.boolean().optional(),
});

// Record measurement schema
export const RecordMeasurementSchema = z.object({
  kpi_id: z.string().uuid("Invalid KPI ID"),
  value: z.number({ message: "Value is required" }),
  date: z.string().min(1, "Date is required"),
  notes: z.string().max(500, "Notes are too long").nullable().optional(),
});

// Update measurement schema
export const UpdateMeasurementSchema = z.object({
  value: z.number().optional(),
  date: z.string().optional(),
  notes: z.string().max(500, "Notes are too long").nullable().optional(),
});

// Export types
export type CreateKpiInput = z.infer<typeof CreateKpiSchema>;
export type UpdateKpiInput = z.infer<typeof UpdateKpiSchema>;
export type RecordMeasurementInput = z.infer<typeof RecordMeasurementSchema>;
export type UpdateMeasurementInput = z.infer<typeof UpdateMeasurementSchema>;
