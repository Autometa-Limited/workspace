"use client";

import { cn } from "@/lib/utils";

interface ContentBlock {
  type: string;
  text?: string;
}

interface ContentRendererProps {
  content: ContentBlock[];
  className?: string;
}

export function ContentRenderer({ content, className }: ContentRendererProps) {
  if (!content || content.length === 0) return null;

  return (
    <div className={cn("space-y-2", className)}>
      {content.map((block, i) => {
        const text = block.text || "";

        switch (block.type) {
          case "heading_1":
            return (
              <h1 key={i} className="text-2xl font-bold mt-6 mb-2">
                {text}
              </h1>
            );
          case "heading_2":
            return (
              <h2 key={i} className="text-xl font-semibold mt-5 mb-2">
                {text}
              </h2>
            );
          case "heading_3":
            return (
              <h3 key={i} className="text-lg font-medium mt-4 mb-1">
                {text}
              </h3>
            );
          case "paragraph":
            return (
              <p key={i} className="text-sm leading-relaxed text-foreground">
                {text}
              </p>
            );
          case "bulleted_list_item":
            return (
              <div key={i} className="flex gap-2 text-sm pl-2">
                <span className="text-muted-foreground shrink-0 mt-1.5">
                  &bull;
                </span>
                <span className="leading-relaxed">{text}</span>
              </div>
            );
          case "numbered_list_item":
            return (
              <div key={i} className="flex gap-2 text-sm pl-2">
                <span className="text-muted-foreground shrink-0 tabular-nums">
                  {i + 1}.
                </span>
                <span className="leading-relaxed">{text}</span>
              </div>
            );
          case "quote":
            return (
              <blockquote
                key={i}
                className="border-l-2 border-muted-foreground/30 pl-4 text-sm italic text-muted-foreground"
              >
                {text}
              </blockquote>
            );
          case "divider":
            return <hr key={i} className="border-border/60 my-4" />;
          default:
            if (text) {
              return (
                <p key={i} className="text-sm leading-relaxed">
                  {text}
                </p>
              );
            }
            return null;
        }
      })}
    </div>
  );
}
