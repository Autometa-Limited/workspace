"use client";

import { useEffect, useState, useTransition } from "react";
import { Users, X } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { hatLabel } from "@/lib/types/task-roles";
import type { TaskRoleWithPerson } from "@/lib/types/task-roles";
import {
  getTaskRoles,
  addTaskRole,
  removeTaskRole,
} from "@/lib/actions/task-roles";
import { useOrgConfig } from "@/contexts/org-config-context";

interface TaskHatsProps {
  taskId: string;
  /** The task's team — selects this team's hat list (override → org → default). */
  teamId?: string | null;
  people: { id: string; name: string }[];
}

export function TaskHats({ taskId, teamId, people }: TaskHatsProps) {
  const { resolveHats } = useOrgConfig();
  const hats = resolveHats(teamId);
  const [roles, setRoles] = useState<TaskRoleWithPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [, startTransition] = useTransition();

  const load = () => {
    void getTaskRoles(taskId).then((r) => {
      setRoles(r);
      setLoading(false);
    });
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskId]);

  const add = (personId: string, role: string) => {
    if (!personId) return;
    startTransition(async () => {
      const res = await addTaskRole(taskId, personId, role);
      if (res.success) load();
    });
  };

  const remove = (id: string) => {
    startTransition(async () => {
      const res = await removeTaskRole(id);
      if (res.success) load();
    });
  };

  return (
    <Card data-testid="task-hats">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Users className="h-4 w-4 text-brand" />
          Hats
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? (
          <p className="text-xs text-muted-foreground">Loading…</p>
        ) : (
          hats.map((hat) => {
            const holders = roles.filter((r) => r.role === hat.key);
            const holderIds = new Set(holders.map((h) => h.person_id));
            const available = people.filter((p) => !holderIds.has(p.id));
            return (
              <div key={hat.key}>
                <div className="text-xs font-medium text-muted-foreground mb-1">
                  {hatLabel(hat.key, hats)}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {holders.map((h) => (
                    <span
                      key={h.id}
                      className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-xs text-orange-700 dark:bg-orange-950/30 dark:text-orange-300"
                    >
                      {h.person?.name ?? "Unknown"}
                      <button
                        type="button"
                        onClick={() => remove(h.id)}
                        className="rounded-full hover:bg-orange-200/60 dark:hover:bg-orange-900/40"
                        aria-label={`Remove ${h.person?.name ?? "person"}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  {holders.length === 0 && (
                    <span className="text-xs text-muted-foreground/60">
                      —
                    </span>
                  )}
                  {available.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        add(e.target.value, hat.key);
                        e.currentTarget.value = "";
                      }}
                      className="h-6 rounded-md border bg-background px-1.5 text-xs text-muted-foreground"
                    >
                      <option value="">+ Add</option>
                      {available.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
