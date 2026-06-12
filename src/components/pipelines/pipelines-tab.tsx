"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Workflow,
  Pencil,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type {
  Pipeline,
  PipelineStage,
  CustomFieldDefinition,
} from "@/lib/types/pipelines";
import {
  getPipelines,
  createPipeline,
  updatePipeline,
  deletePipeline,
  getStagesForPipeline,
  createPipelineStage,
  updatePipelineStage,
  deletePipelineStage,
  reorderPipelineStages,
  getCustomFieldDefinitions,
  createCustomField,
  updateCustomField,
  deleteCustomField,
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

const FIELD_TYPES = [
  { value: "text", label: "Text" },
  { value: "select", label: "Select" },
  { value: "url", label: "URL" },
  { value: "date", label: "Date" },
  { value: "number", label: "Number" },
];

interface EditableStage {
  id: string | null;
  name: string;
  color: string;
  maps_to_status: string;
  is_done: boolean;
  is_cancelled: boolean;
}

interface EditableField {
  id: string | null;
  name: string;
  field_type: string;
  options: string;
  show_on_card: boolean;
  is_required: boolean;
  pipeline_id: string | null; // null = shared across all of the team's pipelines
}

// Scope sentinel for the "all pipelines" option (Select can't use "" / null).
const ALL_PIPELINES = "__all__";

function slugify(name: string, index: number): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
  return base ? `${base}-${index}` : `field-${index}`;
}

interface PipelinesTabProps {
  teams: { id: string; name: string }[];
}

export function PipelinesTab({ teams }: PipelinesTabProps) {
  const router = useRouter();
  const [teamId, setTeamId] = useState<string>(teams[0]?.id ?? "");
  const [loadingTeam, setLoadingTeam] = useState(false);
  const [loadingStages, setLoadingStages] = useState(false);
  const [savingStages, setSavingStages] = useState(false);
  const [savingFields, setSavingFields] = useState(false);

  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [selectedPipelineId, setSelectedPipelineId] = useState<string | null>(
    null,
  );

  const [existingStages, setExistingStages] = useState<PipelineStage[]>([]);
  const [stages, setStages] = useState<EditableStage[]>([]);

  const [existingFields, setExistingFields] = useState<CustomFieldDefinition[]>(
    [],
  );
  const [fields, setFields] = useState<EditableField[]>([]);

  const loadStages = useCallback(async (pipelineId: string) => {
    setLoadingStages(true);
    try {
      const s = await getStagesForPipeline(pipelineId);
      setExistingStages(s);
      setStages(
        s.map((x) => ({
          id: x.id,
          name: x.name,
          color: x.color,
          maps_to_status: x.maps_to_status || "backlog",
          is_done: x.is_done,
          is_cancelled: x.is_cancelled,
        })),
      );
    } finally {
      setLoadingStages(false);
    }
  }, []);

  const loadTeam = useCallback(
    async (tid: string) => {
      if (!tid) return;
      setLoadingTeam(true);
      try {
        const [pls, f] = await Promise.all([
          getPipelines(tid),
          getCustomFieldDefinitions(tid),
        ]);
        setPipelines(pls);
        setExistingFields(f);
        setFields(
          f.map((x) => ({
            id: x.id,
            name: x.name,
            field_type: x.field_type,
            options: Array.isArray(x.options)
              ? (x.options as string[]).join(", ")
              : "",
            show_on_card: x.show_on_card,
            is_required: x.is_required,
            pipeline_id: x.pipeline_id ?? null,
          })),
        );
        const first = pls[0]?.id ?? null;
        setSelectedPipelineId(first);
        if (first) {
          await loadStages(first);
        } else {
          setExistingStages([]);
          setStages([]);
        }
      } finally {
        setLoadingTeam(false);
      }
    },
    [loadStages],
  );

  useEffect(() => {
    void loadTeam(teamId);
  }, [teamId, loadTeam]);

  // ---- Pipeline CRUD ----
  async function addPipeline() {
    const name = window.prompt("New pipeline name (e.g. Feature flow)")?.trim();
    if (!name) return;
    const created = await createPipeline(teamId, { name });
    if (!created) {
      toast.error("Failed to create pipeline");
      return;
    }
    const pls = await getPipelines(teamId);
    setPipelines(pls);
    setSelectedPipelineId(created.id);
    await loadStages(created.id);
    router.refresh();
  }

  async function renamePipeline(p: Pipeline) {
    const name = window.prompt("Rename pipeline", p.name)?.trim();
    if (!name || name === p.name) return;
    const ok = await updatePipeline(p.id, { name });
    if (!ok) {
      toast.error("Failed to rename pipeline");
      return;
    }
    setPipelines((prev) =>
      prev.map((x) => (x.id === p.id ? { ...x, name } : x)),
    );
    router.refresh();
  }

  async function removePipeline(p: Pipeline) {
    if (
      !window.confirm(
        `Delete pipeline "${p.name}"? Its stages will be removed. Tasks on it are kept (their pipeline is cleared).`,
      )
    )
      return;
    const ok = await deletePipeline(p.id);
    if (!ok) {
      toast.error("Failed to delete pipeline");
      return;
    }
    const pls = await getPipelines(teamId);
    setPipelines(pls);
    const next = pls[0]?.id ?? null;
    setSelectedPipelineId(next);
    if (next) await loadStages(next);
    else {
      setExistingStages([]);
      setStages([]);
    }
    router.refresh();
  }

  async function selectPipeline(id: string) {
    setSelectedPipelineId(id);
    await loadStages(id);
  }

  // ---- Stage editor ----
  const updateStage = (i: number, u: Partial<EditableStage>) =>
    setStages((p) => p.map((s, idx) => (idx === i ? { ...s, ...u } : s)));
  const moveStage = (i: number, dir: "up" | "down") => {
    const t = dir === "up" ? i - 1 : i + 1;
    if (t < 0 || t >= stages.length) return;
    setStages((p) => {
      const n = [...p];
      [n[i], n[t]] = [n[t], n[i]];
      return n;
    });
  };
  const addStage = () =>
    setStages((p) => [
      ...p,
      { id: null, name: "", color: "gray", maps_to_status: "todo", is_done: false, is_cancelled: false },
    ]);
  const removeStage = (i: number) =>
    setStages((p) => p.filter((_, idx) => idx !== i));
  const handleStatusChange = (i: number, status: string) =>
    updateStage(i, {
      maps_to_status: status,
      is_done: status === "done",
      is_cancelled: status === "cancelled",
    });

  async function saveStages() {
    if (!selectedPipelineId) {
      toast.error("Create or select a pipeline first");
      return;
    }
    if (stages.some((s) => !s.name.trim())) {
      toast.error("All stages must have a name");
      return;
    }
    setSavingStages(true);
    try {
      const existingIds = new Set(existingStages.map((s) => s.id));
      const currentIds = new Set(stages.filter((s) => s.id).map((s) => s.id!));
      for (const stage of existingStages.filter((s) => !currentIds.has(s.id))) {
        if (!(await deletePipelineStage(stage.id))) {
          toast.error(`Failed to delete stage "${stage.name}"`);
          setSavingStages(false);
          return;
        }
      }
      const savedIds: string[] = [];
      for (let i = 0; i < stages.length; i++) {
        const stage = stages[i];
        const slug = slugify(stage.name, i + 1);
        if (stage.id && existingIds.has(stage.id)) {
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
            setSavingStages(false);
            return;
          }
          savedIds.push(stage.id);
        } else {
          const created = await createPipelineStage(teamId, {
            pipeline_id: selectedPipelineId,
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
            setSavingStages(false);
            return;
          }
          savedIds.push(created.id);
        }
      }
      if (savedIds.length > 1) await reorderPipelineStages(teamId, savedIds);
      toast.success("Pipeline stages saved");
      await loadStages(selectedPipelineId);
      router.refresh();
    } catch (err) {
      console.error(err);
      toast.error("Failed to save pipeline stages");
    } finally {
      setSavingStages(false);
    }
  }

  // ---- Custom field editor (per team, shared across the team's pipelines) ----
  const updateField = (i: number, u: Partial<EditableField>) =>
    setFields((p) => p.map((f, idx) => (idx === i ? { ...f, ...u } : f)));
  const addField = () =>
    setFields((p) => [
      ...p,
      {
        id: null,
        name: "",
        field_type: "text",
        options: "",
        show_on_card: false,
        is_required: false,
        // Default new fields to the pipeline currently selected above, so adding
        // a field while viewing the BRD pipeline scopes it to BRD by default.
        pipeline_id: selectedPipelineId,
      },
    ]);
  const removeField = (i: number) =>
    setFields((p) => p.filter((_, idx) => idx !== i));

  async function saveFields() {
    if (fields.some((f) => !f.name.trim())) {
      toast.error("All fields must have a name");
      return;
    }
    setSavingFields(true);
    try {
      const existingIds = new Set(existingFields.map((f) => f.id));
      const currentIds = new Set(fields.filter((f) => f.id).map((f) => f.id!));
      for (const f of existingFields.filter((f) => !currentIds.has(f.id))) {
        if (!(await deleteCustomField(f.id))) {
          toast.error(`Failed to delete field "${f.name}"`);
          setSavingFields(false);
          return;
        }
      }
      for (let i = 0; i < fields.length; i++) {
        const f = fields[i];
        const options =
          f.field_type === "select"
            ? f.options
                .split(",")
                .map((o) => o.trim())
                .filter(Boolean)
            : undefined;
        if (f.id && existingIds.has(f.id)) {
          const ok = await updateCustomField(f.id, {
            name: f.name,
            field_type: f.field_type,
            options,
            position: i + 1,
            is_required: f.is_required,
            show_on_card: f.show_on_card,
            pipeline_id: f.pipeline_id,
          });
          if (!ok) {
            toast.error(`Failed to update field "${f.name}"`);
            setSavingFields(false);
            return;
          }
        } else {
          const ok = await createCustomField(teamId, {
            name: f.name,
            slug: slugify(f.name, i + 1),
            field_type: f.field_type,
            options,
            position: i + 1,
            is_required: f.is_required,
            show_on_card: f.show_on_card,
            pipeline_id: f.pipeline_id,
          });
          if (!ok) {
            toast.error(`Failed to create field "${f.name}"`);
            setSavingFields(false);
            return;
          }
        }
      }
      toast.success("Custom fields saved");
      await loadTeam(teamId);
      router.refresh();
    } catch (err) {
      console.error(err);
      toast.error("Failed to save custom fields");
    } finally {
      setSavingFields(false);
    }
  }

  if (teams.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No teams yet. Create a team first to configure its pipelines.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        A pipeline is the set of stages a team&apos;s work flows through (e.g.
        Research → In Progress → QA → Released). A team can have several
        pipelines for different kinds of work. This configures the board only —
        task data is unchanged.
      </p>

      {/* Team selector */}
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium">Team</span>
        <select
          value={teamId}
          onChange={(e) => setTeamId(e.target.value)}
          className="rounded-md border bg-background px-3 py-1.5 text-sm"
        >
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        {loadingTeam && (
          <span className="text-xs text-muted-foreground">Loading…</span>
        )}
      </div>

      {/* Pipeline selector */}
      <div className="flex flex-wrap items-center gap-2">
        {pipelines.map((p) => (
          <button
            key={p.id}
            onClick={() => selectPipeline(p.id)}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors",
              selectedPipelineId === p.id
                ? "border-brand bg-orange-50 text-orange-700 dark:bg-orange-950/30 dark:text-orange-300"
                : "hover:bg-muted",
            )}
          >
            <Workflow className="h-3.5 w-3.5" />
            {p.name}
          </button>
        ))}
        <Button variant="outline" size="sm" onClick={addPipeline}>
          <Plus className="mr-1 h-3.5 w-3.5" /> New pipeline
        </Button>
      </div>

      {pipelines.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          No pipelines yet for this team. Click{" "}
          <span className="font-medium">New pipeline</span> to create one.
        </div>
      ) : (
        selectedPipelineId && (
          <>
            {/* Selected pipeline header + actions */}
            {(() => {
              const sel = pipelines.find((p) => p.id === selectedPipelineId);
              if (!sel) return null;
              return (
                <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <Workflow className="h-4 w-4 text-brand" />
                    <span className="text-sm font-semibold">{sel.name}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => renamePipeline(sel)}
                    >
                      <Pencil className="mr-1 h-3.5 w-3.5" /> Rename
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => removePipeline(sel)}
                    >
                      <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                    </Button>
                  </div>
                </div>
              );
            })()}

            {/* Stages */}
            <div className="rounded-lg border">
              <div className="flex items-center gap-2 border-b px-4 py-3">
                <h3 className="text-sm font-semibold">Stages</h3>
                {loadingStages && (
                  <span className="text-xs text-muted-foreground">Loading…</span>
                )}
              </div>
              <div className="space-y-2 p-4">
                <div className="grid grid-cols-[1fr_120px_150px_72px] gap-2 px-1 text-xs font-medium text-muted-foreground">
                  <span>Name</span>
                  <span>Color</span>
                  <span>Maps to Status</span>
                  <span />
                </div>
                {stages.length === 0 && (
                  <p className="px-1 py-2 text-xs text-muted-foreground">
                    No stages yet — add one below.
                  </p>
                )}
                {stages.map((stage, index) => (
                  <div
                    key={stage.id ?? `new-${index}`}
                    className="grid grid-cols-[1fr_120px_150px_72px] items-center gap-2"
                  >
                    <Input
                      value={stage.name}
                      onChange={(e) =>
                        updateStage(index, { name: e.target.value })
                      }
                      placeholder="Stage name"
                      className="h-8 text-sm"
                    />
                    <Select
                      value={stage.color}
                      onValueChange={(v) => updateStage(index, { color: v })}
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
                        {COLOR_OPTIONS.map((c) => (
                          <SelectItem key={c} value={c}>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`h-2.5 w-2.5 rounded-full ${COLOR_DOT_CLASSES[c]}`}
                              />
                              <span className="capitalize">{c}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select
                      value={stage.maps_to_status}
                      onValueChange={(v) => handleStatusChange(index, v)}
                    >
                      <SelectTrigger className="h-8 text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUS_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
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
                        className="h-6 w-6 text-muted-foreground hover:text-destructive"
                        onClick={() => removeStage(index)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
                <div className="flex items-center justify-between pt-2">
                  <Button variant="outline" size="sm" onClick={addStage}>
                    <Plus className="mr-1 h-3.5 w-3.5" /> Add stage
                  </Button>
                  <Button
                    size="sm"
                    onClick={saveStages}
                    disabled={savingStages}
                  >
                    {savingStages ? "Saving…" : "Save stages"}
                  </Button>
                </div>
              </div>
            </div>
          </>
        )
      )}

      {/* Custom fields (per team) */}
      <div className="rounded-lg border">
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <h3 className="text-sm font-semibold">Custom fields</h3>
          <span className="text-xs text-muted-foreground">
            (scope each field to one pipeline, or share across all)
          </span>
        </div>
        <div className="space-y-2 p-4">
          <div className="grid grid-cols-[1fr_104px_136px_1fr_72px_72px_40px] gap-2 px-1 text-xs font-medium text-muted-foreground">
            <span>Name</span>
            <span>Type</span>
            <span>Scope</span>
            <span>Options (for Select, comma-separated)</span>
            <span>On card</span>
            <span>Required</span>
            <span />
          </div>
          {fields.length === 0 && (
            <p className="px-1 py-2 text-xs text-muted-foreground">
              No custom fields yet.
            </p>
          )}
          {fields.map((f, index) => (
            <div
              key={f.id ?? `new-${index}`}
              className="grid grid-cols-[1fr_104px_136px_1fr_72px_72px_40px] items-center gap-2"
            >
              <Input
                value={f.name}
                onChange={(e) => updateField(index, { name: e.target.value })}
                placeholder="Field name"
                className="h-8 text-sm"
              />
              <Select
                value={f.field_type}
                onValueChange={(v) => updateField(index, { field_type: v })}
              >
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FIELD_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={f.pipeline_id ?? ALL_PIPELINES}
                onValueChange={(v) =>
                  updateField(index, {
                    pipeline_id: v === ALL_PIPELINES ? null : v,
                  })
                }
              >
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_PIPELINES}>All pipelines</SelectItem>
                  {pipelines.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                value={f.options}
                onChange={(e) =>
                  updateField(index, { options: e.target.value })
                }
                placeholder={
                  f.field_type === "select" ? "Low, Medium, High" : "—"
                }
                disabled={f.field_type !== "select"}
                className="h-8 text-sm"
              />
              <div className="flex justify-center">
                <Switch
                  checked={f.show_on_card}
                  onCheckedChange={(c) =>
                    updateField(index, { show_on_card: c })
                  }
                />
              </div>
              <div className="flex justify-center">
                <Switch
                  checked={f.is_required}
                  onCheckedChange={(c) =>
                    updateField(index, { is_required: c })
                  }
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-muted-foreground hover:text-destructive"
                onClick={() => removeField(index)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
          <div className="flex items-center justify-between pt-2">
            <Button variant="outline" size="sm" onClick={addField}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Add field
            </Button>
            <Button size="sm" onClick={saveFields} disabled={savingFields}>
              {savingFields ? "Saving…" : "Save fields"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
