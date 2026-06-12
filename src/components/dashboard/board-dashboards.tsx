"use client";

import { useEffect, useState, useTransition } from "react";
import { cn } from "@/lib/utils";
import { DashboardView } from "./dashboard-view";
import { LeadershipView } from "./leadership-view";
import {
  getRoleDashboard,
  getTargetDashboard,
  getDeliveryTargets,
  getLeadershipDashboard,
  type Dashboard,
  type RoleDashboard,
  type LeadershipDashboard,
  type DeliveryTarget,
} from "@/lib/actions/dashboards";

interface Props {
  orgSlug: string;
  dashboards: Dashboard[];
  people: { id: string; name: string }[];
}

/**
 * The Dashboards view inside the team board. Switches between the dashboards
 * configured in Settings → Modules; each renders by its lens (role / product /
 * leadership) — all live from native data.
 */
export function BoardDashboards({ orgSlug, dashboards, people }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(
    dashboards[0]?.id ?? null,
  );
  const [personId, setPersonId] = useState("");
  const [targets, setTargets] = useState<DeliveryTarget[]>([]);
  const [targetId, setTargetId] = useState("");
  const [data, setData] = useState<RoleDashboard | null>(null);
  const [leadership, setLeadership] = useState<LeadershipDashboard | null>(null);
  const [, startTransition] = useTransition();

  const selected = dashboards.find((d) => d.id === selectedId) ?? null;

  // Load pickable product/record targets once.
  useEffect(() => {
    void getDeliveryTargets().then(setTargets);
  }, []);

  useEffect(() => {
    if (!selected) return;
    startTransition(async () => {
      if (selected.lens === "leadership") {
        setLeadership(await getLeadershipDashboard());
      } else if (selected.lens === "product") {
        const tid = targetId || targets[0]?.id || "";
        if (tid) {
          if (!targetId) setTargetId(tid);
          setData(await getTargetDashboard(tid));
        } else {
          setData(null);
        }
      } else {
        setData(await getRoleDashboard(selected.role ?? "", personId || undefined));
      }
    });
  }, [selectedId, personId, targetId, targets]); // eslint-disable-line react-hooks/exhaustive-deps

  if (dashboards.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        No dashboards yet. Create one in{" "}
        <span className="font-medium">Settings → Modules → Dashboards</span>.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Dashboard switcher */}
      <div className="flex flex-wrap items-center gap-2">
        {dashboards.map((d) => (
          <button
            key={d.id}
            onClick={() => {
              setSelectedId(d.id);
              setTargetId("");
            }}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm transition-colors",
              selectedId === d.id
                ? "border-brand bg-orange-50 text-orange-700 dark:bg-orange-950/30 dark:text-orange-300"
                : "hover:bg-muted",
            )}
          >
            {d.name}
          </button>
        ))}

        {/* Per-lens secondary filter */}
        <div className="ml-auto flex items-center gap-2">
          {selected?.lens === "role" && (
            <>
              <span className="text-sm text-muted-foreground">Person</span>
              <select
                value={personId}
                onChange={(e) => setPersonId(e.target.value)}
                className="rounded-md border bg-background px-3 py-1.5 text-sm"
              >
                <option value="">Everyone</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </>
          )}
          {selected?.lens === "product" && (
            <>
              <span className="text-sm text-muted-foreground">Record</span>
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="rounded-md border bg-background px-3 py-1.5 text-sm"
              >
                {targets.length === 0 && <option value="">No linked records</option>}
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.kind}: {t.title}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      </div>

      {/* Lens body */}
      {selected?.lens === "leadership"
        ? leadership && <LeadershipView data={leadership} />
        : data && <DashboardView data={data} orgSlug={orgSlug} />}
    </div>
  );
}
