"use client";

import { createReactBlockSpec } from "@blocknote/react";
import { useEffect, useState } from "react";

interface Heading {
  id: string;
  level: 1 | 2 | 3;
  text: string;
}

function extractText(content: unknown): string {
  if (!content) return "";
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((c) => {
        if (typeof c === "string") return c;
        if (typeof c === "object" && c !== null && "text" in c) {
          return String((c as { text: string }).text || "");
        }
        return "";
      })
      .join("");
  }
  return "";
}

export const TableOfContentsBlock = createReactBlockSpec(
  {
    type: "tableOfContents" as const,
    propSchema: {},
    content: "none",
  },
  {
    render: (props) => {
      const [headings, setHeadings] = useState<Heading[]>([]);

      useEffect(() => {
        const compute = () => {
          const blocks = props.editor.document as Array<{
            id: string;
            type: string;
            props?: { level?: 1 | 2 | 3 };
            content?: unknown;
          }>;
          const list: Heading[] = [];
          for (const b of blocks) {
            if (b.type !== "heading") continue;
            const level = (b.props?.level ?? 1) as 1 | 2 | 3;
            const text = extractText(b.content).trim();
            if (!text) continue;
            list.push({ id: b.id, level, text });
          }
          setHeadings(list);
        };

        compute();
        const unsub = props.editor.onChange(() => compute());
        return () => {
          if (typeof unsub === "function") unsub();
        };
      }, [props.editor]);

      const handleClick = (headingId: string) => {
        const el = document.querySelector(`[data-id="${headingId}"]`);
        if (el && "scrollIntoView" in el) {
          (el as HTMLElement).scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }
      };

      if (headings.length === 0) {
        return (
          <div
            contentEditable={false}
            className="text-sm text-gray-400 dark:text-gray-500 italic px-3 py-2 my-1 border border-dashed border-gray-200 dark:border-gray-800 rounded-md"
          >
            Add headings to this page to populate the table of contents.
          </div>
        );
      }

      return (
        <nav
          contentEditable={false}
          className="flex flex-col gap-0.5 my-1 px-3 py-2 border-l-2 border-gray-200 dark:border-gray-700"
        >
          {headings.map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => handleClick(h.id)}
              className={`text-left text-sm text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-50 hover:underline truncate ${
                h.level === 2 ? "pl-3" : h.level === 3 ? "pl-6" : ""
              }`}
            >
              {h.text}
            </button>
          ))}
        </nav>
      );
    },
  },
);
