"use client";

import { createReactBlockSpec } from "@blocknote/react";
import dynamic from "next/dynamic";

// Lazy-load the KaTeX-backed view so the ~280KB math library + CSS are
// only fetched the first time an equation actually renders on screen —
// the initial workspace bundle stays untouched. ssr:false because KaTeX
// renders client-side and the block is editor-only anyway.
const EquationView = dynamic(
  () => import("./equation-view").then((m) => m.EquationView),
  {
    ssr: false,
    loading: () => (
      <div className="my-1 px-2 py-3 text-center text-sm text-muted-foreground">
        Loading equation…
      </div>
    ),
  },
);

// Block-level LaTeX equation. The source lives on the block prop `latex`
// and is rendered with KaTeX in display mode. content:"none" because the
// equation isn't editable BlockNote text — it has its own source editor.
export const EquationBlock = createReactBlockSpec(
  {
    type: "equation" as const,
    propSchema: {
      latex: { default: "" },
    },
    content: "none",
  },
  {
    render: (props) => (
      <EquationView
        latex={(props.block.props.latex as string) ?? ""}
        editable={props.editor.isEditable}
        onChange={(latex) =>
          props.editor.updateBlock(props.block, {
            props: { latex },
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
          } as any)
        }
      />
    ),
  },
);
