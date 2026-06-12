import { z } from "zod";

export const CreateStandupSchema = z.object({
  yesterday: z.string().max(2000, "Yesterday is too long").nullable().optional(),
  today: z.string().max(2000, "Today is too long").nullable().optional(),
  notes: z.string().max(2000, "Notes is too long").nullable().optional(),
  mood: z.number().min(1).max(5).nullable().optional(),
  date: z.string().optional(),
});

export const UpdateStandupSchema = z.object({
  yesterday: z.string().max(2000, "Yesterday is too long").nullable().optional(),
  today: z.string().max(2000, "Today is too long").nullable().optional(),
  notes: z.string().max(2000, "Notes is too long").nullable().optional(),
  mood: z.number().min(1).max(5).nullable().optional(),
});

export type CreateStandupInput = z.infer<typeof CreateStandupSchema>;
export type UpdateStandupInput = z.infer<typeof UpdateStandupSchema>;
