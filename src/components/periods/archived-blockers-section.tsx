"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Archive, ExternalLink, Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useOrgConfig } from "@/contexts/org-config-context";

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

interface ArchivedBlocker {
  id: string;
  title: string;
  status: string | null;
  priority: string | null;
  created_at: string;
  archived_at: string;
  blocked_team_id: string | null;
  blocked_team_name: string | null;
  reporter_name: string | null;
}

interface ArchivedBlockersSectionProps {
  blockers: ArchivedBlocker[];
  orgSlug: string;
}

const ALL = "__all__";
const UNASSIGNED = "__unassigned__";

export function ArchivedBlockersSection({
  blockers,
  orgSlug,
}: ArchivedBlockersSectionProps) {
  const { plural } = useOrgConfig();
  const BP = plural("Blockers");
  const [selected, setSelected] = useState<string>(ALL);

  const teamOptions = useMemo(() => {
    const names = new Set<string>();
    let hasUnassigned = false;
    for (const b of blockers) {
      if (b.blocked_team_name) names.add(b.blocked_team_name);
      else hasUnassigned = true;
    }
    return {
      hasUnassigned,
      teamNames: Array.from(names).sort((a, b) => a.localeCompare(b)),
    };
  }, [blockers]);

  const filtered = useMemo(() => {
    if (selected === ALL) return blockers;
    if (selected === UNASSIGNED) {
      return blockers.filter((b) => !b.blocked_team_name);
    }
    return blockers.filter((b) => b.blocked_team_name === selected);
  }, [blockers, selected]);

  if (blockers.length === 0) return null;

  const priorityClass = (p: string | null) => {
    switch (p) {
      case "critical":
        return "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300";
      case "high":
        return "bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-300";
      case "medium":
        return "bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300";
      default:
        return "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400";
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Archive className="h-5 w-5 text-slate-500" />
          Archived {BP} ({filtered.length}
          {filtered.length !== blockers.length && ` of ${blockers.length}`})
        </h2>
        <Select value={selected} onValueChange={setSelected}>
          <SelectTrigger className="w-56 h-9 font-medium">
            <SelectValue>
              {selected === ALL
                ? "All teams"
                : selected === UNASSIGNED
                  ? "Unassigned"
                  : selected}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All teams</SelectItem>
            {teamOptions.hasUnassigned && (
              <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
            )}
            {teamOptions.teamNames.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-3">
        {filtered.map((b) => (
          <Card
            key={b.id}
            className="hover:shadow-md transition-shadow border-slate-200 dark:border-slate-700"
          >
            <CardContent className="pt-4 pb-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-medium">{b.title}</p>
                    {b.priority && (
                      <Badge
                        variant="secondary"
                        className={`text-xs ${priorityClass(b.priority)}`}
                      >
                        {b.priority}
                      </Badge>
                    )}
                    {b.blocked_team_name ? (
                      <Badge
                        variant="secondary"
                        className="text-xs bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300"
                      >
                        <Users className="h-3 w-3 mr-1" />
                        {b.blocked_team_name}
                      </Badge>
                    ) : (
                      <Badge
                        variant="secondary"
                        className="text-xs bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400"
                      >
                        Unassigned
                      </Badge>
                    )}
                  </div>
                  {b.reporter_name && (
                    <p className="text-xs text-muted-foreground mt-1">
                      Reporter: {b.reporter_name}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground mt-1">
                    Created {formatDate(b.created_at)} · Archived{" "}
                    {formatDate(b.archived_at)}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {b.status && (
                    <Badge
                      variant="secondary"
                      className="text-xs bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                    >
                      {b.status}
                    </Badge>
                  )}
                  <Link href={`/org/${orgSlug}/blockers/${b.id}`}>
                    <Button variant="ghost" size="icon" className="h-8 w-8">
                      <ExternalLink className="h-4 w-4" />
                    </Button>
                  </Link>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
