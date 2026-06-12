"use client";

import { type ComponentPropsWithoutRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Sparkles } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  GROOMING_VERDICT_CONFIG,
  type TaskGrooming,
} from "@/lib/types/tasks";

interface TaskGroomingCardProps {
  grooming: TaskGrooming | null;
}

// Compact markdown styles for the grooming summary (no `prose` plugin).
const md = {
  p: (p: ComponentPropsWithoutRef<"p">) => (
    <p className="my-1.5 text-sm leading-relaxed" {...p} />
  ),
  ul: (p: ComponentPropsWithoutRef<"ul">) => (
    <ul className="my-1.5 ml-5 list-disc space-y-1 text-sm" {...p} />
  ),
  ol: (p: ComponentPropsWithoutRef<"ol">) => (
    <ol className="my-1.5 ml-5 list-decimal space-y-1 text-sm" {...p} />
  ),
  li: (p: ComponentPropsWithoutRef<"li">) => (
    <li className="text-sm leading-relaxed" {...p} />
  ),
  strong: (p: ComponentPropsWithoutRef<"strong">) => (
    <strong className="font-semibold" {...p} />
  ),
  h3: (p: ComponentPropsWithoutRef<"h3">) => (
    <h3 className="mt-3 mb-1 text-sm font-semibold first:mt-0" {...p} />
  ),
  a: (p: ComponentPropsWithoutRef<"a">) => (
    <a
      className="text-primary underline underline-offset-2"
      target="_blank"
      rel="noopener noreferrer"
      {...p}
    />
  ),
};

function relTime(iso: string): string {
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Latest AI grooming verdict for a delivery artifact. Read-only — written by the
 * in-app agent via record_task_grooming. Renders nothing until first groomed.
 */
export function TaskGroomingCard({ grooming }: TaskGroomingCardProps) {
  if (!grooming) return null;
  const cfg =
    GROOMING_VERDICT_CONFIG[grooming.verdict] ??
    GROOMING_VERDICT_CONFIG.needs_grooming;

  return (
    <Card data-testid="task-grooming">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
          <span className="flex items-center gap-2">
            <Sparkles className="h-4 w-4" />
            Grooming
          </span>
          <Badge className={cn("text-xs", cfg.color)}>{cfg.label}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {grooming.decision && (
          <p className="text-sm">
            <span className="text-muted-foreground">Execution decision: </span>
            {grooming.decision}
          </p>
        )}
        <div data-testid="task-grooming-summary">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={md}>
            {grooming.summary}
          </ReactMarkdown>
        </div>
        <p className="pt-1 text-xs text-muted-foreground">
          Groomed by AI · {relTime(grooming.checked_at)}
        </p>
      </CardContent>
    </Card>
  );
}
