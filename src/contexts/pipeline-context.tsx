"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { PipelineStage } from "@/lib/types/pipelines";

interface PipelineContextValue {
  /** All pipeline stages for the current org */
  stages: PipelineStage[];
  /** Get stages for a specific team */
  getTeamStages: (teamId: string) => PipelineStage[];
  /** Check if a team has custom pipeline */
  hasCustomPipeline: (teamId: string) => boolean;
  /** Get the status options for a team (custom stages or default) */
  getStatusOptions: (teamId: string) => { value: string; label: string }[];
  /** Get display label for a status value — returns custom stage name if available */
  getStatusLabel: (teamId: string, status: string) => string;
}

const PipelineContext = createContext<PipelineContextValue | null>(null);

const DEFAULT_STATUS_OPTIONS = [
  { value: "backlog", label: "Backlog" },
  { value: "todo", label: "To Do" },
  { value: "in_progress", label: "In Progress" },
  { value: "in_review", label: "In Review" },
  { value: "done", label: "Done" },
  { value: "blocked", label: "Blocked" },
];

interface PipelineProviderProps {
  stages: PipelineStage[];
  children: ReactNode;
}

export function PipelineProvider({ stages, children }: PipelineProviderProps) {
  const getTeamStages = (teamId: string) =>
    stages.filter((s) => s.team_id === teamId);

  const hasCustomPipeline = (teamId: string) =>
    stages.some((s) => s.team_id === teamId);

  const getStatusOptions = (teamId: string) => {
    const teamStages = getTeamStages(teamId);
    if (teamStages.length > 0) {
      return teamStages.map((s) => ({
        value: s.maps_to_status || s.slug,
        label: s.name,
      }));
    }
    return DEFAULT_STATUS_OPTIONS;
  };

  const getStatusLabel = (teamId: string, status: string) => {
    const teamStages = getTeamStages(teamId);
    if (teamStages.length > 0) {
      const stage = teamStages.find((s) => s.maps_to_status === status);
      if (stage) return stage.name;
    }
    const defaultOpt = DEFAULT_STATUS_OPTIONS.find((o) => o.value === status);
    return defaultOpt?.label || status;
  };

  return (
    <PipelineContext.Provider
      value={{
        stages,
        getTeamStages,
        hasCustomPipeline,
        getStatusOptions,
        getStatusLabel,
      }}
    >
      {children}
    </PipelineContext.Provider>
  );
}

export function usePipeline() {
  const context = useContext(PipelineContext);
  if (!context) {
    throw new Error("usePipeline must be used within a PipelineProvider");
  }
  return context;
}
