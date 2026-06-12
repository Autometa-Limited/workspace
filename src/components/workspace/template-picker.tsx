"use client";

import { useState, type ReactNode } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { DotsSixVertical } from "@phosphor-icons/react/dist/csr/DotsSixVertical";
import { DotsThree } from "@phosphor-icons/react/dist/csr/DotsThree";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { Question } from "@phosphor-icons/react/dist/csr/Question";
import { RenderStoredIcon } from "./render-stored-icon";

interface TemplateOption {
  id: string;
  name: string;
  icon: string | null;
  is_default: boolean;
}

interface TemplatePickerProps {
  templates: TemplateOption[];
  onSelectBlank: () => void;
  onSelectTemplate: (templateId: string) => void;
  onNewTemplate?: () => void;
  databaseName?: string;
  trigger: ReactNode;
}

export function TemplatePicker({
  templates,
  onSelectBlank,
  onSelectTemplate,
  onNewTemplate,
  databaseName,
  trigger,
}: TemplatePickerProps) {
  const [open, setOpen] = useState(false);

  // Previously short-circuited to onSelectBlank when there were 0
  // templates AND no onNewTemplate handler. That meant databases
  // without any templates (e.g. Sponsorship Dashboard) created a
  // blank row instantly, with no picker at all — Notion shows the
  // picker anyway with Empty + New template as a discovery affordance.
  // Always render the popover; the empty-state branch below covers
  // the no-templates case.

  // Click always opens the dropdown — the trigger renders a caret
  // (▼) and users reasonably expect that to mean "menu". An earlier
  // version short-circuited bare clicks to apply the default template
  // directly when one was configured, but the dropdown only opening
  // via right-click / shift-click was non-discoverable: from the user
  // POV the caret was decorative and clicking it did nothing visible.
  // The default still gets primary placement at the top of the
  // dropdown with a "Default" badge so picking it stays one click,
  // and Notion's actual UX is a split button (main = default, caret =
  // menu) which our trigger doesn't currently render anyway.
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        className="w-[calc(100vw-1.5rem)] max-w-80 p-0 overflow-hidden"
        align="end"
        sideOffset={6}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3 pt-3 pb-2">
          <span className="text-sm font-medium text-foreground">
            Templates{databaseName ? ` for ${databaseName}` : ""}
          </span>
          <Question className="h-4 w-4 text-muted-foreground/50" />
        </div>

        {/* Template list */}
        {templates.length > 0 && (
          <div className="px-1 pb-1">
            {templates.map((t) => (
              <button
                key={t.id}
                className="group/tpl flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded-md hover:bg-muted/70 transition-colors text-left"
                onClick={() => {
                  setOpen(false);
                  onSelectTemplate(t.id);
                }}
              >
                <DotsSixVertical className="h-3.5 w-3.5 text-muted-foreground/40 shrink-0 opacity-0 group-hover/tpl:opacity-100 transition-opacity" />
                <span className="shrink-0 w-4 text-center text-base leading-none inline-flex items-center justify-center">
                  {t.icon ? (
                    <RenderStoredIcon
                      value={t.icon}
                      size={16}
                      className="text-muted-foreground"
                    />
                  ) : (
                    <FileText className="h-4 w-4 text-muted-foreground inline" />
                  )}
                </span>
                <span className="truncate flex-1">{t.name}</span>
                {t.is_default && (
                  <span className="text-[10px] font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                    Default
                  </span>
                )}
                <DotsThree className="h-4 w-4 text-muted-foreground/40 shrink-0 opacity-0 group-hover/tpl:opacity-100 transition-opacity" />
              </button>
            ))}

            {/* Empty option */}
            <button
              className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded-md hover:bg-muted/70 transition-colors text-left"
              onClick={() => {
                setOpen(false);
                onSelectBlank();
              }}
            >
              <span className="w-3.5 shrink-0" />
              <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
              <span className="flex-1">Empty</span>
              <DotsThree className="h-4 w-4 text-muted-foreground/40 shrink-0 opacity-0 group-hover/tpl:opacity-100 transition-opacity" />
            </button>
          </div>
        )}

        {/* Empty state (no templates) */}
        {templates.length === 0 && (
          <div className="px-1 pb-1">
            <button
              className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded-md hover:bg-muted/70 transition-colors text-left"
              onClick={() => {
                setOpen(false);
                onSelectBlank();
              }}
            >
              <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
              <span className="flex-1">Empty</span>
            </button>
          </div>
        )}

        {/* Footer — New template */}
        {onNewTemplate && (
          <>
            <div className="h-px bg-border/60" />
            <button
              className="flex items-center gap-2 w-full px-3 py-2 text-sm text-muted-foreground hover:bg-muted/70 hover:text-foreground transition-colors"
              onClick={() => {
                setOpen(false);
                onNewTemplate();
              }}
            >
              <Plus className="h-4 w-4" />
              <span>New template</span>
            </button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
