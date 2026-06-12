"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Trash2, LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getDashboards,
  createDashboard,
  deleteDashboard,
  getDashboardRoles,
  type Dashboard,
  type DashboardRole,
} from "@/lib/actions/dashboards";

interface Props {
  teams: { id: string; name: string }[];
}

/**
 * Create/configure dashboards. A dashboard = name + role (from the live,
 * data-driven roles list) + scope (org-wide or a team). Shown later inside the
 * team board area. Nothing hardcoded — pick any role that exists.
 */
export function DashboardsTab({ teams }: Props) {
  const [scope, setScope] = useState<string>(""); // "" = org-wide
  const [roles, setRoles] = useState<DashboardRole[]>([]);
  const [dashboards, setDashboards] = useState<Dashboard[]>([]);
  const [name, setName] = useState("");
  const [lens, setLens] = useState("role");
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(false);
  const [, startTransition] = useTransition();

  const LENSES = [
    { key: "role", label: "By role (hat)" },
    { key: "product", label: "By product / record" },
    { key: "leadership", label: "Leadership (org rollup)" },
  ];

  const load = () => {
    setLoading(true);
    void Promise.all([getDashboardRoles(), getDashboards(scope || undefined)]).then(
      ([r, d]) => {
        setRoles(r);
        if (!role && r[0]) setRole(r[0].key);
        setDashboards(d);
        setLoading(false);
      },
    );
  };

  useEffect(load, [scope]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = () =>
    startTransition(async () => {
      if (!name.trim()) {
        toast.error("Name required");
        return;
      }
      if (lens === "role" && !role) {
        toast.error("Pick a role for a role dashboard");
        return;
      }
      const res = await createDashboard(
        name.trim(),
        lens,
        lens === "role" ? role : null,
        scope || null,
      );
      if (res.success) {
        toast.success("Dashboard created");
        setName("");
        load();
      } else {
        toast.error("Failed to create", { description: res.error });
      }
    });

  const remove = (id: string) =>
    startTransition(async () => {
      const res = await deleteDashboard(id);
      if (res.success) load();
      else toast.error("Failed to delete", { description: res.error });
    });

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        A dashboard is a named, role-scoped lens shown inside the team board. The
        role list is live — add a hat anywhere and it shows up here. Org-wide or
        scoped to one team.
      </p>

      {/* Scope */}
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium">Scope</span>
        <select
          value={scope}
          onChange={(e) => setScope(e.target.value)}
          className="rounded-md border bg-background px-3 py-1.5 text-sm"
        >
          <option value="">Org-wide</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      {/* Create row */}
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground">Name</label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. QA queue"
            className="w-48"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground">Lens</label>
          <select
            value={lens}
            onChange={(e) => setLens(e.target.value)}
            className="rounded-md border bg-background px-3 py-2 text-sm"
          >
            {LENSES.map((l) => (
              <option key={l.key} value={l.key}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
        {lens === "role" && (
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            >
              {roles.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        )}
        <Button onClick={add} size="sm">
          <Plus className="mr-1 h-4 w-4" /> Add dashboard
        </Button>
      </div>

      {/* List */}
      <div className="rounded-lg border">
        {loading ? (
          <p className="p-3 text-sm text-muted-foreground">Loading…</p>
        ) : dashboards.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">
            No dashboards yet for this scope.
          </p>
        ) : (
          dashboards.map((d) => (
            <div
              key={d.id}
              className="flex items-center justify-between border-b px-3 py-2 text-sm last:border-b-0"
            >
              <span className="flex items-center gap-2">
                <LayoutDashboard className="h-4 w-4 text-brand" />
                <span className="font-medium">{d.name}</span>
                <span className="text-xs text-muted-foreground">
                  {LENSES.find((l) => l.key === d.lens)?.label ?? d.lens}
                  {d.role
                    ? ` · ${roles.find((r) => r.key === d.role)?.label ?? d.role}`
                    : ""}
                  {d.team_id ? "" : " · org-wide"}
                </span>
              </span>
              <button
                onClick={() => remove(d.id)}
                className="text-muted-foreground hover:text-destructive"
                aria-label="Delete dashboard"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
