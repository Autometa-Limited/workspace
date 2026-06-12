"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Building2, CheckCircle2, ExternalLink, Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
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

interface ClosedOKR {
  id: string;
  objective: string;
  description: string | null;
  progress_percent: number;
  closing_remarks: string | null;
  closed_at: string | null;
  type: "company" | "team";
  team_name?: string;
  owner_name?: string;
}

interface ClosedOKRsSectionProps {
  okrs: ClosedOKR[];
  orgSlug: string;
}

const ALL = "__all__";
const COMPANY_KEY = "__company__";

export function ClosedOKRsSection({ okrs, orgSlug }: ClosedOKRsSectionProps) {
  const { plural } = useOrgConfig();
  const OP = plural("OKRs");
  const [selected, setSelected] = useState<string>(ALL);

  const teamOptions = useMemo(() => {
    const names = new Set<string>();
    let hasCompany = false;
    for (const o of okrs) {
      if (o.type === "company") hasCompany = true;
      else if (o.team_name) names.add(o.team_name);
    }
    return {
      hasCompany,
      teamNames: Array.from(names).sort((a, b) => a.localeCompare(b)),
    };
  }, [okrs]);

  const filtered = useMemo(() => {
    if (selected === ALL) return okrs;
    if (selected === COMPANY_KEY)
      return okrs.filter((o) => o.type === "company");
    return okrs.filter((o) => o.type === "team" && o.team_name === selected);
  }, [okrs, selected]);

  if (okrs.length === 0) return null;

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-slate-500" />
          Closed {OP} ({filtered.length}
          {filtered.length !== okrs.length && ` of ${okrs.length}`})
        </h2>
        <Select value={selected} onValueChange={setSelected}>
          <SelectTrigger className="w-56 h-9 font-medium">
            <SelectValue placeholder="Filter by team">
              {selected === ALL
                ? "All teams"
                : selected === COMPANY_KEY
                  ? "Company {OP}"
                  : selected}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All teams</SelectItem>
            {teamOptions.hasCompany && (
              <SelectItem value={COMPANY_KEY}>Company {OP}</SelectItem>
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
        {filtered.map((okr) => (
          <Card
            key={okr.id}
            className="hover:shadow-md transition-shadow border-slate-200 dark:border-slate-700"
          >
            <CardContent className="pt-4 pb-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-medium">{okr.objective}</p>
                    {okr.type === "company" ? (
                      <Badge
                        variant="secondary"
                        className="text-xs bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300"
                      >
                        <Building2 className="h-3 w-3 mr-1" />
                        Company
                      </Badge>
                    ) : (
                      <Badge
                        variant="secondary"
                        className="text-xs bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300"
                      >
                        <Users className="h-3 w-3 mr-1" />
                        {okr.team_name || "Team"}
                      </Badge>
                    )}
                  </div>
                  {okr.owner_name && (
                    <p className="text-xs text-muted-foreground mt-1">
                      Owner: {okr.owner_name}
                    </p>
                  )}
                  {okr.closing_remarks && (
                    <p className="text-sm text-muted-foreground mt-2 italic">
                      &ldquo;{okr.closing_remarks}&rdquo;
                    </p>
                  )}
                  {okr.closed_at && (
                    <p className="text-xs text-muted-foreground mt-1">
                      Closed {formatDate(okr.closed_at)}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <div className="flex items-center gap-2">
                      <Progress
                        value={okr.progress_percent}
                        className="h-2 w-20"
                      />
                      <span className="text-sm font-medium">
                        {okr.progress_percent}%
                      </span>
                    </div>
                    <Badge
                      variant="secondary"
                      className="text-xs mt-1 bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                    >
                      Closed
                    </Badge>
                  </div>
                  <Link href={`/org/${orgSlug}/okrs/${okr.id}`}>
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
