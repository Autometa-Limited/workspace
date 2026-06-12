"use client";

import { createReactBlockSpec } from "@blocknote/react";

const CALLOUT_TYPES = {
  info: {
    label: "i",
    bg: "bg-blue-50 dark:bg-blue-950/30",
    border: "border-blue-200 dark:border-blue-800",
    icon: "text-blue-500",
  },
  warning: {
    label: "!",
    bg: "bg-yellow-50 dark:bg-yellow-950/30",
    border: "border-yellow-200 dark:border-yellow-800",
    icon: "text-yellow-500",
  },
  success: {
    label: "✓",
    bg: "bg-green-50 dark:bg-green-950/30",
    border: "border-green-200 dark:border-green-800",
    icon: "text-green-500",
  },
  error: {
    label: "×",
    bg: "bg-red-50 dark:bg-red-950/30",
    border: "border-red-200 dark:border-red-800",
    icon: "text-red-500",
  },
  tip: {
    label: "*",
    bg: "bg-purple-50 dark:bg-purple-950/30",
    border: "border-purple-200 dark:border-purple-800",
    icon: "text-purple-500",
  },
};

export const CalloutBlock = createReactBlockSpec(
  {
    type: "callout" as const,
    propSchema: {
      calloutType: {
        default: "info" as const,
        values: ["info", "warning", "success", "error", "tip"] as const,
      },
    },
    content: "inline",
  },
  {
    render: (props) => {
      const type = props.block.props.calloutType as keyof typeof CALLOUT_TYPES;
      const style = CALLOUT_TYPES[type] || CALLOUT_TYPES.info;

      return (
        <div
          className={`flex gap-3 p-3 rounded-lg border ${style.bg} ${style.border} my-1`}
        >
          <div className="shrink-0 select-none">
            <button
              contentEditable={false}
              className={`cursor-pointer hover:scale-110 transition-transform font-bold text-sm w-5 h-5 flex items-center justify-center rounded ${style.icon}`}
              onClick={() => {
                const types = Object.keys(CALLOUT_TYPES) as Array<
                  keyof typeof CALLOUT_TYPES
                >;
                const currentIdx = types.indexOf(type);
                const nextType = types[(currentIdx + 1) % types.length];
                props.editor.updateBlock(props.block, {
                  props: { calloutType: nextType },
                } as any);
              }}
            >
              {style.label}
            </button>
          </div>
          <div className="flex-1 min-w-0" ref={props.contentRef} />
        </div>
      );
    },
  },
);
