"use client";

import { createReactBlockSpec } from "@blocknote/react";
import { useState } from "react";
import { CursorClick } from "@phosphor-icons/react/dist/csr/CursorClick";
import { Gear } from "@phosphor-icons/react/dist/csr/Gear";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

// Notion-style action button. The block renders a clickable button
// that either navigates to a URL or copies a value to the clipboard.
// Configuration is inline (hover → Gear popover) so the editor flow
// stays uninterrupted.

type ButtonAction = "url" | "copy";

const VARIANTS = {
  default: "bg-primary text-primary-foreground hover:bg-primary/90",
  outline: "border border-border bg-background hover:bg-muted/60",
  ghost: "hover:bg-muted/60",
} as const;

type Variant = keyof typeof VARIANTS;

function isSafeUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:" || u.protocol === "mailto:";
  } catch {
    return false;
  }
}

export const ButtonBlock = createReactBlockSpec(
  {
    type: "actionButton" as const,
    propSchema: {
      label: { default: "Click me" },
      action: { default: "url" as const, values: ["url", "copy"] as const },
      value: { default: "" },
      variant: {
        default: "default" as const,
        values: ["default", "outline", "ghost"] as const,
      },
    },
    content: "none",
  },
  {
    render: (props) => {
      const { label, action, value, variant } = props.block.props;
      const [copied, setCopied] = useState(false);
      const [open, setOpen] = useState(false);
      const [draftLabel, setDraftLabel] = useState(label);
      const [draftAction, setDraftAction] = useState<ButtonAction>(action as ButtonAction);
      const [draftValue, setDraftValue] = useState(value);
      const [draftVariant, setDraftVariant] = useState<Variant>(variant as Variant);

      const save = () => {
        (
          props.editor as unknown as {
            updateBlock: (
              block: unknown,
              upd: { props: Record<string, string> },
            ) => void;
          }
        ).updateBlock(props.block, {
          props: {
            label: draftLabel.trim() || "Click me",
            action: draftAction,
            value: draftValue,
            variant: draftVariant,
          },
        });
        setOpen(false);
      };

      const handleClick = () => {
        if (action === "url") {
          if (!value || !isSafeUrl(value)) return;
          window.open(value, "_blank", "noopener,noreferrer");
          return;
        }
        if (action === "copy" && value) {
          navigator.clipboard.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }
      };

      const isUnconfigured = !value;
      const className = `inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${VARIANTS[variant as Variant] ?? VARIANTS.default} ${isUnconfigured ? "opacity-60" : ""}`;

      return (
        <div
          className="my-2 flex items-center gap-2 group/btn"
          contentEditable={false}
        >
          <button
            type="button"
            onClick={handleClick}
            className={className}
            disabled={isUnconfigured}
            title={isUnconfigured ? "Configure this button to enable it" : undefined}
          >
            <CursorClick className="h-3.5 w-3.5" />
            {copied ? "Copied!" : label || "Click me"}
          </button>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="opacity-0 group-hover/btn:opacity-100 transition-opacity text-muted-foreground hover:text-foreground p-1 rounded"
                title="Configure button"
              >
                <Gear className="h-3.5 w-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-72 space-y-3" align="start">
              <div className="space-y-1">
                <label className="text-xs font-medium">Label</label>
                <Input
                  value={draftLabel}
                  onChange={(e) => setDraftLabel(e.target.value)}
                  placeholder="Click me"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Action</label>
                <div className="flex gap-1">
                  {(["url", "copy"] as ButtonAction[]).map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setDraftAction(a)}
                      className={`flex-1 px-2 py-1 text-xs rounded border ${draftAction === a ? "border-primary bg-primary/10" : "border-border hover:bg-muted"}`}
                    >
                      {a === "url" ? "Open URL" : "Copy text"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">
                  {draftAction === "url" ? "URL" : "Text to copy"}
                </label>
                <Input
                  value={draftValue}
                  onChange={(e) => setDraftValue(e.target.value)}
                  placeholder={
                    draftAction === "url" ? "https://…" : "Text to put on clipboard"
                  }
                />
                {draftAction === "url" && draftValue && !isSafeUrl(draftValue) && (
                  <p className="text-xs text-destructive">
                    Use https://, http://, or mailto:
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Style</label>
                <div className="flex gap-1">
                  {(Object.keys(VARIANTS) as Variant[]).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setDraftVariant(v)}
                      className={`flex-1 px-2 py-1 text-xs rounded border capitalize ${draftVariant === v ? "border-primary bg-primary/10" : "border-border hover:bg-muted"}`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setOpen(false)}
                >
                  Cancel
                </Button>
                <Button size="sm" onClick={save}>
                  Save
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      );
    },
  },
);
