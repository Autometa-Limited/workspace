"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Settings, Plus, Trash2, ChevronUp, ChevronDown } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PipelineStage } from "@/lib/types/pipelines";
import {
  createPipelineStage,
  updatePipelineStage,
  deletePipelineStage,
  reorderPipelineStages,
  autoAssignTasksToStages,
  ensureDefaultPipeline,
} from "@/lib/actions/pipelines";

const STATUS_OPTIONS = [
  { value: "backlog", label: "Backlog" },
  { value: "todo", label: "To Do" },
  { value: "in_progress", label: "In Progress" },
  { value: "in_review", label: "In Review" },
  { value: "done", label: "Done" },
  { value: "blocked", label: "Blocked" },
  { value: "cancelled", label: "Cancelled" },
];

const COLOR_OPTIONS = [
  "gray",
  "amber",
  "blue",
  "purple",
  "green",
  "red",
  "orange",
  "pink",
] as const;

const COLOR_DOT_CLASSES: Record<string, string> = {
  gray: "bg-gray-400",
  amber: "bg-warning",
  blue: "bg-info",
  purple: "bg-purple-400",
  green: "bg-success",
  red: "bg-destructive",
  orange: "bg-brand",
  pink: "bg-pink-400",
};

interface EditableStage {
  id: string | null; // null = new stage
  name: string;
  color: string;
  maps_to_status: string;
  is_done: boolean;
  is_cancelled: boolean;
}

const DEFAULT_STAGES: EditableStage[] = [
  {
    id: null,
    name: "Backlog",
    color: "gray",
    maps_to_status: "backlog",
    is_done: false,
    is_cancelled: false,
  },
  {
    id: null,
    name: "To Do",
    color: "amber",
    maps_to_status: "todo",
    is_done: false,
    is_cancelled: false,
  },
  {
    id: null,
    name: "In Progress",
    color: "blue",
    maps_to_status: "in_progress",
    is_done: false,
    is_cancelled: false,
  },
  {
    id: null,
    name: "In Review",
    color: "purple",
    maps_to_status: "in_review",
    is_done: false,
    is_cancelled: false,
  },
  {
    id: null,
    name: "Done",
    color: "green",
    maps_to_status: "done",
    is_done: true,
    is_cancelled: false,
  },
];

function slugify(name: string, index: number): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
  // Append index to guarantee uniqueness within the team
  return base ? `${base}-${index}` : `stage-${index}`;
}

interface PipelineSettingsDialogProps {
  teamId: string;
  stages: PipelineStage[];
}

export function PipelineSettingsDialog({
  teamId,
  stages: existingStages,
}: PipelineSettingsDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const initialStages: EditableStage[] =
    existingStages.length > 0
      ? existingStages.map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          maps_to_status: s.maps_to_status || "backlog",
          is_done: s.is_done,
          is_cancelled: s.is_cancelled,
        }))
      : DEFAULT_STAGES.map((s) => ({ ...s }));

  const [stages, setStages] = useState<EditableStage[]>(initialStages);

  const resetStages = useCallback(() => {
    const fresh =
      existingStages.length > 0
        ? existingStages.map((s) => ({
            id: s.id,
            name: s.name,
            color: s.color,
            maps_to_status: s.maps_to_status || "backlog",
            is_done: s.is_done,
            is_cancelled: s.is_cancelled,
          }))
        : DEFAULT_STAGES.map((s) => ({ ...s }));
    setStages(fresh);
  }, [existingStages]);

  function updateStage(index: number, updates: Partial<EditableStage>) {
    setStages((prev) =>
      prev.map((s, i) => (i === index ? { ...s, ...updates } : s)),
    );
  }

  function moveStage(index: number, direction: "up" | "down") {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= stages.length) return;
    setStages((prev) => {
      const next = [...prev];
      [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
      return next;
    });
  }

  function addStage() {
    setStages((prev) => [
      ...prev,
      {
        id: null,
        name: "",
        color: "gray",
        maps_to_status: "todo",
        is_done: false,
        is_cancelled: false,
      },
    ]);
  }

  function removeStage(index: number) {
    setStages((prev) => prev.filter((_, i) => i !== index));
  }

  function handleStatusChange(index: number, status: string) {
    const is_done = status === "done";
    const is_cancelled = status === "cancelled";
    updateStage(index, { maps_to_status: status, is_done, is_cancelled });
  }

  async function handleSave() {
    // Validate
    const emptyNames = stages.some((s) => !s.name.trim());
    if (emptyNames) {
      toast.error("All stages must have a name");
      return;
    }

    setSaving(true);
    try {
      // Stages now belong to a pipeline. The board edits the team's first
      // pipeline — reuse the one the existing stages live on, or create a
      // Default pipeline for a team that has none yet.
      let pipelineId = existingStages[0]?.pipeline_id ?? null;
      if (!pipelineId) {
        const dp = await ensureDefaultPipeline(teamId);
        if (!dp) {
          toast.error("Could not resolve a pipeline for this team");
          setSaving(false);
          return;
        }
        pipelineId = dp.id;
      }

      const existingIds = new Set(existingStages.map((s) => s.id));
      const currentIds = new Set(stages.filter((s) => s.id).map((s) => s.id!));

      // Delete removed stages
      const toDelete = existingStages.filter((s) => !currentIds.has(s.id));
      for (const stage of toDelete) {
        const ok = await deletePipelineStage(stage.id);
        if (!ok) {
          toast.error(`Failed to delete stage "${stage.name}"`);
          setSaving(false);
          return;
        }
      }

      // Create new stages and update existing ones
      const savedIds: string[] = [];
      for (let i = 0; i < stages.length; i++) {
        const stage = stages[i];
        const slug = slugify(stage.name, i + 1);

        if (stage.id && existingIds.has(stage.id)) {
          // Update existing
          const existing = existingStages.find((s) => s.id === stage.id);
          const needsUpdate =
            existing &&
            (existing.name !== stage.name ||
              existing.color !== stage.color ||
              existing.maps_to_status !== stage.maps_to_status ||
              existing.is_done !== stage.is_done ||
              existing.is_cancelled !== stage.is_cancelled ||
              existing.position !== i + 1);

          if (needsUpdate) {
            const updated = await updatePipelineStage(stage.id, {
              name: stage.name,
              color: stage.color,
              position: i + 1,
              is_done: stage.is_done,
              is_cancelled: stage.is_cancelled,
              maps_to_status: stage.maps_to_status,
            });
            if (!updated) {
              toast.error(`Failed to update stage "${stage.name}"`);
              setSaving(false);
              return;
            }
          }
          savedIds.push(stage.id);
        } else {
          // Create new
          const created = await createPipelineStage(teamId, {
            pipeline_id: pipelineId,
            name: stage.name,
            slug,
            color: stage.color,
            position: i + 1,
            is_done: stage.is_done,
            is_cancelled: stage.is_cancelled,
            maps_to_status: stage.maps_to_status,
          });
          if (!created) {
            toast.error(`Failed to create stage "${stage.name}"`);
            setSaving(false);
            return;
          }
          savedIds.push(created.id);
        }
      }

      // Reorder if we have existing stages that may have shifted
      if (savedIds.length > 1) {
        await reorderPipelineStages(teamId, savedIds);
      }

      // Auto-assign existing tasks to their pipeline stages
      await autoAssignTasksToStages(teamId);

      toast.success("Pipeline stages saved");
      setOpen(false);
      router.refresh();
    } catch (err) {
      console.error("Error saving pipeline stages:", err);
      toast.error("Failed to save pipeline stages");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(val) => {
        setOpen(val);
        if (val) resetStages();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8">
          <Settings className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pipeline Stages</DialogTitle>
        </DialogHeader>

        <div className="space-y-2 mt-4">
          {/* Column headers */}
          <div className="grid grid-cols-[1fr_120px_150px_72px] gap-2 px-1 text-xs font-medium text-muted-foreground">
            <span>Name</span>
            <span>Color</span>
            <span>Maps to Status</span>
            <span />
          </div>

          {stages.map((stage, index) => (
            <div
              key={stage.id ?? `new-${index}`}
              className="grid grid-cols-[1fr_120px_150px_72px] gap-2 items-center"
            >
              {/* Name */}
              <Input
                value={stage.name}
                onChange={(e) => updateStage(index, { name: e.target.value })}
                placeholder="Stage name"
                className="h-8 text-sm"
              />

              {/* Color */}
              <Select
                value={stage.color}
                onValueChange={(val) => updateStage(index, { color: val })}
              >
                <SelectTrigger className="h-8 text-sm">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${COLOR_DOT_CLASSES[stage.color] || COLOR_DOT_CLASSES.gray}`}
                    />
                    <SelectValue />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  {COLOR_OPTIONS.map((color) => (
                    <SelectItem key={color} value={color}>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${COLOR_DOT_CLASSES[color]}`}
                        />
                        <span className="capitalize">{color}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Maps to Status */}
              <Select
                value={stage.maps_to_status}
                onValueChange={(val) => handleStatusChange(index, val)}
              >
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Actions */}
              <div className="flex items-center gap-0.5">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  onClick={() => moveStage(index, "up")}
                  disabled={index === 0}
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  onClick={() => moveStage(index, "down")}
                  disabled={index === stages.length - 1}
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-destructive hover:text-destructive"
                  onClick={() => removeStage(index)}
                  disabled={stages.length <= 1}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between mt-4">
          <Button
            variant="outline"
            size="sm"
            onClick={addStage}
            className="gap-1"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Stage
          </Button>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
