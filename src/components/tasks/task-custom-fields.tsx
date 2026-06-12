"use client";

import { useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { toast } from "sonner";
import { setTaskCustomFieldValue } from "@/lib/actions/pipelines";
import type {
  CustomFieldDefinition,
  TaskCustomFieldValue,
} from "@/lib/types/pipelines";

interface TaskCustomFieldsProps {
  taskId: string;
  defs: CustomFieldDefinition[];
  initialValues: TaskCustomFieldValue[];
}

// Sentinel for clearing a select field (shadcn Select can't use "" as a value).
const NONE = "__none__";

/**
 * Renders the team's custom field definitions on the task detail page as
 * editable controls and persists each change via setTaskCustomFieldValue.
 * Field definitions are created in Settings → Modules → Pipelines; this is the
 * place those fields actually get filled in on a work item. Renders nothing
 * when the team has no custom fields defined.
 */
export function TaskCustomFields({
  taskId,
  defs,
  initialValues,
}: TaskCustomFieldsProps) {
  const initial = () => {
    const map: Record<string, string> = {};
    for (const v of initialValues) {
      if (v.value != null) map[v.field_id] = v.value;
    }
    return map;
  };
  // `values` drives the controlled inputs (updates on every keystroke);
  // `savedRef` is the last persisted value, so blur/change only saves a real
  // change (comparing against the live `values` would always look unchanged).
  const [values, setValues] = useState<Record<string, string>>(initial);
  const savedRef = useRef<Record<string, string>>(initial());
  const [savingId, setSavingId] = useState<string | null>(null);

  if (defs.length === 0) return null;

  const save = async (fieldId: string, next: string) => {
    const prev = savedRef.current[fieldId] ?? "";
    if (next === prev) return;
    savedRef.current[fieldId] = next;
    setValues((s) => ({ ...s, [fieldId]: next }));
    setSavingId(fieldId);
    const ok = await setTaskCustomFieldValue(taskId, fieldId, next || null);
    setSavingId(null);
    if (!ok) {
      savedRef.current[fieldId] = prev;
      setValues((s) => ({ ...s, [fieldId]: prev }));
      toast.error("Failed to save field");
    } else {
      toast.success("Saved");
    }
  };

  return (
    <Card data-testid="task-custom-fields">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          Fields
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {defs.map((def) => {
          const value = values[def.id] ?? "";
          const options = (def.options as string[] | null) ?? [];
          const busy = savingId === def.id;
          return (
            <div
              key={def.id}
              className="grid grid-cols-[140px_1fr] items-center gap-2"
            >
              <span className="text-sm text-muted-foreground truncate">
                {def.name}
                {def.is_required && (
                  <span className="text-destructive ml-0.5">*</span>
                )}
              </span>
              {def.field_type === "select" ? (
                <Select
                  value={value || NONE}
                  onValueChange={(v) => save(def.id, v === NONE ? "" : v)}
                  disabled={busy}
                >
                  <SelectTrigger className="h-8 text-sm">
                    <span className={value ? "" : "text-muted-foreground"}>
                      {value || "None"}
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>None</SelectItem>
                    {options.map((opt) => (
                      <SelectItem key={opt} value={opt}>
                        {opt}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  type={
                    def.field_type === "number"
                      ? "number"
                      : def.field_type === "date"
                        ? "date"
                        : def.field_type === "url"
                          ? "url"
                          : "text"
                  }
                  value={value}
                  disabled={busy}
                  placeholder={def.field_type === "url" ? "https://..." : "—"}
                  onChange={(e) =>
                    setValues((s) => ({ ...s, [def.id]: e.target.value }))
                  }
                  onBlur={(e) => save(def.id, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && def.field_type !== "date") {
                      e.currentTarget.blur();
                    }
                  }}
                  className="h-8 text-sm"
                />
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
