"use client";

import { createReactBlockSpec } from "@blocknote/react";

export const NumberChartBlock = createReactBlockSpec(
  {
    type: "numberChart" as const,
    propSchema: {
      label: { default: "Untitled metric" },
      value: { default: "0" },
      unit: { default: "" },
    },
    content: "none",
  },
  {
    render: (props) => {
      const { label, value, unit } = props.block.props;
      const editable = props.editor.isEditable;

      const update = (
        patch: Partial<{ label: string; value: string; unit: string }>,
      ) => {
        props.editor.updateBlock(props.block, { props: patch } as any);
      };

      return (
        <div
          className="flex flex-col gap-1 px-4 py-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 my-1"
          contentEditable={false}
        >
          <div
            className="flex items-baseline gap-1"
            contentEditable={editable}
            suppressContentEditableWarning
            onBlur={(e) =>
              update({ value: e.currentTarget.innerText.trim() || "0" })
            }
          >
            <span className="text-3xl font-bold text-gray-900 dark:text-gray-50 leading-none">
              {value}
            </span>
            {(unit || editable) && (
              <span
                className="text-base font-medium text-gray-500 dark:text-gray-400"
                contentEditable={editable}
                suppressContentEditableWarning
                onBlur={(e) =>
                  update({ unit: e.currentTarget.innerText.trim() })
                }
              >
                {unit || "unit"}
              </span>
            )}
          </div>
          <div
            className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400"
            contentEditable={editable}
            suppressContentEditableWarning
            onBlur={(e) =>
              update({
                label: e.currentTarget.innerText.trim() || "Untitled metric",
              })
            }
          >
            {label}
          </div>
        </div>
      );
    },
  },
);
