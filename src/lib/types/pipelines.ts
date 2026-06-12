import type { Database } from "./database";

export type Pipeline = Database["public"]["Tables"]["pipelines"]["Row"];
export type PipelineInsert =
  Database["public"]["Tables"]["pipelines"]["Insert"];
export type PipelineUpdate =
  Database["public"]["Tables"]["pipelines"]["Update"];

export type PipelineStage =
  Database["public"]["Tables"]["pipeline_stages"]["Row"];
export type PipelineStageInsert =
  Database["public"]["Tables"]["pipeline_stages"]["Insert"];
export type PipelineStageUpdate =
  Database["public"]["Tables"]["pipeline_stages"]["Update"];

export type CustomFieldDefinition =
  Database["public"]["Tables"]["custom_field_definitions"]["Row"];
export type CustomFieldDefinitionInsert =
  Database["public"]["Tables"]["custom_field_definitions"]["Insert"];
export type CustomFieldDefinitionUpdate =
  Database["public"]["Tables"]["custom_field_definitions"]["Update"];

export type TaskCustomFieldValue =
  Database["public"]["Tables"]["task_custom_field_values"]["Row"];

// Stage colors for UI
export const STAGE_COLORS: Record<
  string,
  { bg: string; text: string; border: string }
> = {
  gray: {
    bg: "bg-gray-100 dark:bg-gray-800",
    text: "text-gray-700 dark:text-gray-300",
    border: "border-gray-300 dark:border-gray-600",
  },
  amber: {
    bg: "bg-amber-100 dark:bg-amber-900/30",
    text: "text-amber-700 dark:text-amber-300",
    border: "border-amber-300 dark:border-amber-600",
  },
  blue: {
    bg: "bg-blue-100 dark:bg-blue-900/30",
    text: "text-blue-700 dark:text-blue-300",
    border: "border-blue-300 dark:border-blue-600",
  },
  purple: {
    bg: "bg-purple-100 dark:bg-purple-900/30",
    text: "text-purple-700 dark:text-purple-300",
    border: "border-purple-300 dark:border-purple-600",
  },
  green: {
    bg: "bg-green-100 dark:bg-green-900/30",
    text: "text-green-700 dark:text-green-300",
    border: "border-green-300 dark:border-green-600",
  },
  red: {
    bg: "bg-red-100 dark:bg-red-900/30",
    text: "text-red-700 dark:text-red-300",
    border: "border-red-300 dark:border-red-600",
  },
  orange: {
    bg: "bg-orange-100 dark:bg-orange-900/30",
    text: "text-orange-700 dark:text-orange-300",
    border: "border-orange-300 dark:border-orange-600",
  },
  pink: {
    bg: "bg-pink-100 dark:bg-pink-900/30",
    text: "text-pink-700 dark:text-pink-300",
    border: "border-pink-300 dark:border-pink-600",
  },
};

export const FIELD_TYPES = ["text", "select", "url", "date", "number"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
