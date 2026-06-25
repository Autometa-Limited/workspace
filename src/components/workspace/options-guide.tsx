"use client";

import { useState } from "react";
import { Lightbulb } from "@phosphor-icons/react/dist/csr/Lightbulb";
import { X } from "@phosphor-icons/react/dist/csr/X";

// Inline, dismissible guide shown when a board/grouped view is grouped by a
// select/status property that has NO options yet — so the surface looks empty
// and the user can't tell why. Walks them to the fix ("add an option"). It
// auto-disappears the moment an option exists (the caller only renders it while
// the option list is empty), so there's no nag once it's resolved. Reusable +
// theme-token / dashed house style (no hardcoded colours).
export function OptionsGuide({
  propName,
  onAddOption,
  hint,
}: {
  propName: string;
  // When provided, an "Add an option" CTA is shown (e.g. the board wires it to
  // its New-group flow). Omit it to show the guide as a plain hint (e.g. the
  // table view, where options are added from the column menu).
  onAddOption?: () => void;
  // Optional extra line, e.g. telling the table user where to add options.
  hint?: string;
}) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  return (
    <div className="mx-2 mb-3 mt-1 flex items-start gap-3 rounded-2xl border-2 border-dashed border-border bg-muted/30 px-4 py-3">
      <Lightbulb className="mt-0.5 h-5 w-5 shrink-0 text-primary" weight="duotone" />
      <div className="flex-1 text-sm">
        <p className="font-medium text-foreground">
          Add options to “{propName}” to see your stages
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          A status/select property starts empty. Add options like{" "}
          <span className="font-medium text-foreground">To do</span>,{" "}
          <span className="font-medium text-foreground">In progress</span>,{" "}
          <span className="font-medium text-foreground">Done</span> — each one
          becomes a column here.
        </p>
        {hint && (
          <p className="mt-1 text-xs italic text-muted-foreground">{hint}</p>
        )}
        {onAddOption && (
          <button
            type="button"
            onClick={onAddOption}
            className="mt-2 inline-flex items-center rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            + Add an option
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss"
        className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
