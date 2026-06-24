"use client";

// Heavy half of the equation block: this module statically imports KaTeX
// (+ its CSS), so it MUST only ever be pulled in via next/dynamic (see
// equation-block.tsx). That keeps ~280KB of KaTeX out of the initial
// workspace bundle — it loads the first time an equation block renders.
import { useEffect, useMemo, useRef, useState } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

function renderKatex(latex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      output: "html",
      // Render unknown commands in red rather than throwing, so a typo
      // never crashes the editor — matches Notion's forgiving behaviour.
      errorColor: "hsl(var(--destructive))",
    });
  } catch (err) {
    return `<span style="color:hsl(var(--destructive))">${
      err instanceof Error ? err.message : "Invalid equation"
    }</span>`;
  }
}

export interface EquationViewProps {
  latex: string;
  editable: boolean;
  onChange: (latex: string) => void;
}

export function EquationView({ latex, editable, onChange }: EquationViewProps) {
  // Start in edit mode when the block is brand new (no source yet) so the
  // user lands directly on the input after picking "/equation".
  const [editing, setEditing] = useState(editable && latex.trim() === "");
  const [draft, setDraft] = useState(latex);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Keep the draft in sync if the stored value changes from elsewhere
  // (e.g. a collaborator's edit) while we're not actively editing.
  useEffect(() => {
    if (!editing) setDraft(latex);
  }, [latex, editing]);

  useEffect(() => {
    if (editing) textareaRef.current?.focus();
  }, [editing]);

  const displayHtml = useMemo(() => renderKatex(latex, true), [latex]);
  const previewHtml = useMemo(() => renderKatex(draft, true), [draft]);

  const commit = () => {
    setEditing(false);
    if (draft !== latex) onChange(draft);
  };

  if (editing) {
    return (
      <div
        className="my-1 rounded-2xl border-2 border-dashed border-border bg-muted/20 p-3"
        contentEditable={false}
      >
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              commit();
            }
            if (e.key === "Escape") {
              e.preventDefault();
              setDraft(latex);
              setEditing(false);
            }
          }}
          placeholder="e.g. \\frac{a}{b} = c^2 + \\sqrt{d}"
          spellCheck={false}
          className="w-full resize-y rounded-lg border border-border bg-background p-2 font-mono text-sm outline-none focus:ring-1 focus:ring-ring min-h-[64px]"
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <div
            className="min-h-[1.5rem] flex-1 overflow-x-auto text-foreground"
            // eslint-disable-next-line react/no-danger
            dangerouslySetInnerHTML={{ __html: previewHtml }}
          />
          <span className="shrink-0 select-none text-[11px] text-muted-foreground">
            ⌘/Ctrl+Enter to save · Esc to cancel
          </span>
        </div>
      </div>
    );
  }

  const isEmpty = latex.trim() === "";
  return (
    <div
      contentEditable={false}
      onClick={() => editable && setEditing(true)}
      className={`my-1 overflow-x-auto rounded-lg px-2 py-3 text-center text-foreground transition-colors ${
        editable ? "cursor-pointer hover:bg-muted/30" : ""
      }`}
    >
      {isEmpty ? (
        <span className="text-sm italic text-muted-foreground">
          Empty equation — click to edit
        </span>
      ) : (
        <span
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: displayHtml }}
        />
      )}
    </div>
  );
}
