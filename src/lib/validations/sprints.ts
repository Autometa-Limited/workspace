import { z } from "zod";

export const CreateSprintSchema = z.object({
  team_id: z.string().uuid("Invalid team ID"),
  name: z.string().min(1, "Name is required").max(100, "Name is too long"),
  number: z.number().int().positive().nullable().optional(),
  start_date: z.string().min(1, "Start date is required"),
  end_date: z.string().min(1, "End date is required"),
  goals: z.string().max(2000, "Goals is too long").nullable().optional(),
}).refine((data) => {
  const start = new Date(data.start_date);
  const end = new Date(data.end_date);
  return end > start;
}, {
  message: "End date must be after start date",
  path: ["end_date"],
});

export const UpdateSprintSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name is too long").optional(),
  number: z.number().int().positive().nullable().optional(),
  start_date: z.string().optional(),
  end_date: z.string().optional(),
  goals: z.string().max(2000, "Goals is too long").nullable().optional(),
  status: z.enum(["planning", "active", "completed", "cancelled"]).optional(),
});

export const UpdateSprintStatusSchema = z.object({
  status: z.enum(["planning", "active", "completed", "cancelled"]),
});

export type CreateSprintInput = z.infer<typeof CreateSprintSchema>;
export type UpdateSprintInput = z.infer<typeof UpdateSprintSchema>;
export type UpdateSprintStatusInput = z.infer<typeof UpdateSprintStatusSchema>;
