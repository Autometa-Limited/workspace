"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TASK_PRIORITY_CONFIG } from "@/lib/types/tasks";
import type { RoleDashboard } from "@/lib/actions/dashboards";

/** Presentational render of a role dashboard: stage distribution + feature
 *  list. Used inside the team board's Dashboards view. */
export function DashboardView({
  data,
  orgSlug,
}: {
  data: RoleDashboard;
  orgSlug: string;
}) {
  const max = Math.max(1, ...data.byStage.map((s) => s.count));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">By stage</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.byStage.length === 0 ? (
            <p className="text-sm text-muted-foreground">No features.</p>
          ) : (
            data.byStage.map((s) => (
              <div key={s.stage} className="flex items-center gap-3">
                <span className="w-40 shrink-0 truncate text-sm">{s.stage}</span>
                <div className="h-2.5 flex-1 rounded-full bg-muted">
                  <div
                    className="h-2.5 rounded-full bg-brand"
                    style={{ width: `${(s.count / max) * 100}%` }}
                  />
                </div>
                <span className="w-8 shrink-0 text-right text-sm tabular-nums">
                  {s.count}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Features</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.features.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing assigned for this role yet.
            </p>
          ) : (
            data.features.map((f) => {
              const prio = f.priority
                ? TASK_PRIORITY_CONFIG[
                    f.priority as keyof typeof TASK_PRIORITY_CONFIG
                  ]
                : null;
              return (
                <Link
                  key={f.id}
                  href={`/org/${orgSlug}/tasks/${f.id}`}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-sm hover:bg-muted/50"
                >
                  <span className="font-medium">{f.title}</span>
                  {f.stage && (
                    <Badge variant="secondary" className="text-[11px]">
                      {f.stage}
                    </Badge>
                  )}
                  {prio && (
                    <span className="text-[11px] text-muted-foreground">
                      {prio.label}
                    </span>
                  )}
                  {f.links.map((l, i) => (
                    <span
                      key={i}
                      className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                    >
                      {l.kind}: {l.title}
                    </span>
                  ))}
                  {f.holders.length > 0 && (
                    <span className="ml-auto text-[11px] text-muted-foreground">
                      {f.holders.join(", ")}
                    </span>
                  )}
                </Link>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
