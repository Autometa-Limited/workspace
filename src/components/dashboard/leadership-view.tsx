"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { LeadershipDashboard } from "@/lib/actions/dashboards";

/** Org-wide rollup view (Leadership lens): totals + work by stage / product /
 *  hat. */
export function LeadershipView({ data }: { data: LeadershipDashboard }) {
  const maxStage = Math.max(1, ...data.byStage.map((s) => s.count));

  const Stat = ({ label, value }: { label: string; value: number }) => (
    <Card>
      <CardContent className="p-4">
        <div className="text-2xl font-semibold tabular-nums">{value}</div>
        <div className="text-xs text-muted-foreground">{label}</div>
      </CardContent>
    </Card>
  );

  const List = ({
    title,
    rows,
  }: {
    title: string;
    rows: { label: string; count: number }[];
  }) => (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1.5">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">None.</p>
        ) : (
          rows.map((r) => (
            <div
              key={r.label}
              className="flex items-center justify-between text-sm"
            >
              <span className="truncate">{r.label}</span>
              <span className="tabular-nums text-muted-foreground">{r.count}</span>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Total features" value={data.totalFeatures} />
        <Stat label="Shipped" value={data.shipped} />
        <Stat label="Blocked" value={data.blocked} />
      </div>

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
                    style={{ width: `${(s.count / maxStage) * 100}%` }}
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

      <div className="grid gap-4 md:grid-cols-2">
        <List title="Work by product / record" rows={data.byProduct} />
        <List title="Work by hat" rows={data.byHat} />
      </div>
    </div>
  );
}
