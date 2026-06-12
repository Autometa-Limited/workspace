"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { Files } from "@phosphor-icons/react/dist/csr/Files";
import { Info } from "@phosphor-icons/react/dist/csr/Info";
import { updateDatabaseProperty } from "@/lib/actions/workspace";
import type { DatabaseProperty } from "@/lib/actions/workspace";

interface SubpageTemplateConfigProps {
  property: DatabaseProperty;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SubpageTemplateConfig({
  property,
  open,
  onOpenChange,
}: SubpageTemplateConfigProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Get stage values from property options
  const options = (property.options || {}) as Record<string, unknown>;
  const stageValues = (options.values as string[]) || [];
  const existingTemplates =
    (options.subpage_templates as Record<string, string[]>) || {};

  // Local state for editing
  const [templates, setTemplates] =
    useState<Record<string, string[]>>(existingTemplates);
  const [newSubpageName, setNewSubpageName] = useState<Record<string, string>>(
    {},
  );

  const addSubpage = (stage: string) => {
    const name = (newSubpageName[stage] || "").trim();
    if (!name) return;

    setTemplates((prev) => ({
      ...prev,
      [stage]: [...(prev[stage] || []), name],
    }));
    setNewSubpageName((prev) => ({ ...prev, [stage]: "" }));
  };

  const removeSubpage = (stage: string, index: number) => {
    setTemplates((prev) => {
      const updated = [...(prev[stage] || [])];
      updated.splice(index, 1);
      if (updated.length === 0) {
        const { [stage]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [stage]: updated };
    });
  };

  const handleSave = () => {
    startTransition(async () => {
      const updatedOptions = {
        ...options,
        subpage_templates:
          Object.keys(templates).length > 0 ? templates : undefined,
      };

      const ok = await updateDatabaseProperty(property.id, {
        options: updatedOptions,
      });
      if (ok) {
        router.refresh();
        onOpenChange(false);
      }
    });
  };

  if (stageValues.length === 0) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Subpage Templates</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-4">
            Add options/values to this property first before configuring subpage
            templates.
          </p>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Files className="h-5 w-5" />
            Subpage Templates — {property.name}
          </DialogTitle>
        </DialogHeader>

        <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-lg text-xs text-muted-foreground">
          <Info className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            When a row enters a stage, these subpages are automatically created.
            Once created, they stay even if the row moves to another stage.
          </span>
        </div>

        <div className="space-y-4 py-2">
          {stageValues.map((stage) => (
            <div key={stage} className="space-y-2">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-xs">
                  {stage}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {templates[stage]?.length || 0} subpage
                  {(templates[stage]?.length || 0) !== 1 ? "s" : ""}
                </span>
              </div>

              {/* Existing subpages for this stage */}
              {templates[stage]?.map((name, idx) => (
                <div key={idx} className="flex items-center gap-2 pl-4 text-sm">
                  <span className="flex-1">{name}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-muted-foreground hover:text-destructive"
                    onClick={() => removeSubpage(stage, idx)}
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              ))}

              {/* Add new subpage input */}
              <div className="flex items-center gap-2 pl-4">
                <Input
                  placeholder="Subpage name..."
                  value={newSubpageName[stage] || ""}
                  onChange={(e) =>
                    setNewSubpageName((prev) => ({
                      ...prev,
                      [stage]: e.target.value,
                    }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addSubpage(stage);
                    }
                  }}
                  className="h-7 text-sm flex-1"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => addSubpage(stage)}
                  disabled={!(newSubpageName[stage] || "").trim()}
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isPending}>
            {isPending ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
