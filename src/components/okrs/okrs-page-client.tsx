"use client";

import { useState, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Building2, Users, ChevronDown, ChevronUp, Filter, Eye, EyeOff, Archive, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { OKRCard } from "./okr-card";
import type { CompanyOKR, TeamOKR } from "@/lib/types/okrs";
import { isClosedOkrStatus, byRunningFirst } from "@/lib/types/okrs";
import { useOrgConfig } from "@/contexts/org-config-context";

interface OKRsPageClientProps {
  companyOKRs: CompanyOKR[];
  teamOKRs: TeamOKR[];
  teams: { id: string; name: string }[];
  periods: { id: string; name: string }[];
  orgSlug: string;
  canManageCompanyOKRs?: boolean;
  userTeamIds?: string[];
}

export function OKRsPageClient({
  companyOKRs,
  teamOKRs,
  teams,
  periods,
  orgSlug,
  canManageCompanyOKRs = false,
  userTeamIds = [],
}: OKRsPageClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { plural } = useOrgConfig();
  const OP = plural("OKRs"); // "OKRs" or org alias
  const activeTab = (searchParams.get("tab") === "records" ? "records" : "active") as "active" | "records";

  const [expandAll, setExpandAll] = useState(false);
  const [showCompanyOKRs, setShowCompanyOKRs] = useState(true);
  const [selectedTeam, setSelectedTeam] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");

  // Split active vs closed. "Closed" here means terminal (closed OR frozen) —
  // both are kept out of the running list and archived under Records.
  const activeCompanyOKRs = useMemo(() => companyOKRs.filter(o => !isClosedOkrStatus(o.status)), [companyOKRs]);
  const closedCompanyOKRs = useMemo(() => companyOKRs.filter(o => isClosedOkrStatus(o.status)), [companyOKRs]);
  const activeTeamOKRs = useMemo(() => teamOKRs.filter(o => !isClosedOkrStatus(o.status)), [teamOKRs]);
  const closedTeamOKRs = useMemo(() => teamOKRs.filter(o => isClosedOkrStatus(o.status)), [teamOKRs]);

  // Filter active OKRs, then sort running ones to the top (stable sort keeps the
  // server's display_order within each rank).
  const filteredActiveTeamOKRs = useMemo(() => {
    return activeTeamOKRs
      .filter((okr) => {
        if (selectedTeam !== "all" && okr.team_id !== selectedTeam) return false;
        if (selectedStatus !== "all" && okr.status !== selectedStatus) return false;
        return true;
      })
      .sort(byRunningFirst);
  }, [activeTeamOKRs, selectedTeam, selectedStatus]);

  const filteredActiveCompanyOKRs = useMemo(() => {
    return activeCompanyOKRs
      .filter((okr) => {
        if (selectedStatus !== "all" && okr.status !== selectedStatus) return false;
        return true;
      })
      .sort(byRunningFirst);
  }, [activeCompanyOKRs, selectedStatus]);

  // Filter closed OKRs
  const filteredClosedTeamOKRs = useMemo(() => {
    return closedTeamOKRs.filter((okr) => {
      if (selectedTeam !== "all" && okr.team_id !== selectedTeam) return false;
      return true;
    });
  }, [closedTeamOKRs, selectedTeam]);

  const filteredClosedCompanyOKRs = closedCompanyOKRs;

  const visibleActiveCompanyOKRs = showCompanyOKRs ? filteredActiveCompanyOKRs : [];
  const totalActiveOKRs = visibleActiveCompanyOKRs.length + filteredActiveTeamOKRs.length;
  const totalClosedOKRs = filteredClosedCompanyOKRs.length + filteredClosedTeamOKRs.length;
  const hasFilters = selectedTeam !== "all" || selectedStatus !== "all";

  const toolbar = (
    <div className="flex items-center justify-between flex-wrap gap-4 mb-6">
      <div className="flex items-center gap-3">
        <Select value={selectedTeam} onValueChange={setSelectedTeam}>
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="All Teams" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Teams</SelectItem>
            {teams.map((team) => (
              <SelectItem key={team.id} value={team.id}>
                {team.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={selectedStatus} onValueChange={setSelectedStatus}>
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder="All Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>

        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelectedTeam("all");
              setSelectedStatus("all");
            }}
          >
            Clear filters
          </Button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setExpandAll(!expandAll)}
        >
          {expandAll ? (
            <>
              <ChevronUp className="h-4 w-4 mr-1" />
              Collapse All
            </>
          ) : (
            <>
              <ChevronDown className="h-4 w-4 mr-1" />
              Expand All
            </>
          )}
        </Button>
        <Button
          variant="outline"
          size="icon"
          className={!showCompanyOKRs ? "text-muted-foreground" : ""}
          onClick={() => setShowCompanyOKRs(!showCompanyOKRs)}
          title={
            showCompanyOKRs ? `Hide Company ${OP}` : `Show Company ${OP}`
          }
        >
          <div className="relative">
            <Building2 className="h-4 w-4" />
            {!showCompanyOKRs && (
              <EyeOff className="h-3 w-3 absolute -bottom-1 -right-1 bg-background rounded-full" />
            )}
          </div>
        </Button>
      </div>
    </div>
  );

  return (
    <Tabs value={activeTab} onValueChange={(v) => router.push(`?tab=${v}`)} className="space-y-0">
      <TabsList className="mb-4">
        <TabsTrigger value="active" className="gap-2">
          <FileText className="h-4 w-4" />
          Active OKRs
          {totalActiveOKRs > 0 && (
            <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-xs">
              {totalActiveOKRs}
            </Badge>
          )}
        </TabsTrigger>
        <TabsTrigger value="records" className="gap-2">
          <Archive className="h-4 w-4" />
          Documentation &amp; Records
          {totalClosedOKRs > 0 && (
            <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-xs">
              {totalClosedOKRs}
            </Badge>
          )}
        </TabsTrigger>
      </TabsList>

      {/* Active OKRs Tab */}
      <TabsContent value="active" className="space-y-4">
        {toolbar}
        {totalActiveOKRs === 0 ? (
          <EmptyState hasFilters={hasFilters} type="active" />
        ) : (
          <div className="space-y-6">
            {visibleActiveCompanyOKRs.length > 0 && (
              <section>
                <h2 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-2">
                  <Building2 className="h-4 w-4" />
                  Company {OP} ({visibleActiveCompanyOKRs.length})
                </h2>
                <div className="space-y-2">
                  {visibleActiveCompanyOKRs.map((okr) => (
                    <OKRCard
                      key={okr.id}
                      okr={okr}
                      type="company"
                      orgSlug={orgSlug}
                      defaultExpanded={expandAll}
                      canManage={canManageCompanyOKRs}
                      periods={periods}
                    />
                  ))}
                </div>
              </section>
            )}

            {filteredActiveTeamOKRs.length > 0 && (
              <section>
                <h2 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-2">
                  <Users className="h-4 w-4" />
                  Team {OP} ({filteredActiveTeamOKRs.length})
                </h2>
                <div className="space-y-2">
                  {filteredActiveTeamOKRs.map((okr) => (
                    <OKRCard
                      key={okr.id}
                      okr={okr}
                      type="team"
                      orgSlug={orgSlug}
                      defaultExpanded={expandAll}
                      canManage={canManageCompanyOKRs || userTeamIds.includes(okr.team_id)}
                      periods={periods}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </TabsContent>

      {/* Documentation & Records Tab */}
      <TabsContent value="records" className="space-y-4">
        {/* Team filter for closed OKRs */}
        <div className="flex items-center gap-3 mb-6">
          <Select value={selectedTeam} onValueChange={setSelectedTeam}>
            <SelectTrigger className="w-[160px]">
              <SelectValue placeholder="All Teams" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Teams</SelectItem>
              {teams.map((team) => (
                <SelectItem key={team.id} value={team.id}>
                  {team.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {selectedTeam !== "all" && (
            <Button variant="ghost" size="sm" onClick={() => setSelectedTeam("all")}>
              Clear filter
            </Button>
          )}
        </div>

        {totalClosedOKRs === 0 ? (
          <EmptyState hasFilters={selectedTeam !== "all"} type="records" />
        ) : (
          <div className="space-y-6">
            {filteredClosedCompanyOKRs.length > 0 && (
              <section>
                <h2 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-2">
                  <Building2 className="h-4 w-4" />
                  Company {OP} ({filteredClosedCompanyOKRs.length})
                </h2>
                <div className="space-y-2">
                  {filteredClosedCompanyOKRs.map((okr) => (
                    <ClosedOKRCard key={okr.id} okr={okr} type="company" orgSlug={orgSlug} canManage={canManageCompanyOKRs} expandAll={expandAll} periods={periods} />
                  ))}
                </div>
              </section>
            )}

            {filteredClosedTeamOKRs.length > 0 && (
              <section>
                <h2 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-2">
                  <Users className="h-4 w-4" />
                  Team {OP} ({filteredClosedTeamOKRs.length})
                </h2>
                <div className="space-y-2">
                  {filteredClosedTeamOKRs.map((okr) => (
                    <ClosedOKRCard key={okr.id} okr={okr} type="team" orgSlug={orgSlug} canManage={canManageCompanyOKRs || userTeamIds.includes((okr as TeamOKR).team_id)} expandAll={expandAll} periods={periods} />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </TabsContent>
    </Tabs>
  );
}

function ClosedOKRCard({
  okr,
  type,
  orgSlug,
  canManage,
  expandAll,
  periods,
}: {
  okr: CompanyOKR | TeamOKR;
  type: "company" | "team";
  orgSlug: string;
  canManage: boolean;
  expandAll: boolean;
  periods: { id: string; name: string }[];
}) {
  return (
    <div className="space-y-1">
      <OKRCard
        okr={okr}
        type={type}
        orgSlug={orgSlug}
        defaultExpanded={expandAll}
        canManage={canManage}
        periods={periods}
      />
      {okr.closing_remarks && (
        <div className="ml-4 pl-4 border-l-2 border-slate-200 dark:border-slate-700">
          <p className="text-xs text-muted-foreground font-medium mb-0.5">Closing remarks</p>
          <p className="text-sm text-muted-foreground italic">{okr.closing_remarks}</p>
          {okr.closed_at && (
            <p className="text-xs text-muted-foreground mt-1">
              Closed on {new Date(okr.closed_at).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function EmptyState({ hasFilters, type }: { hasFilters: boolean; type: "active" | "records" }) {
  const { plural } = useOrgConfig();
  const OP = plural("OKRs");
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-6 sm:p-12 text-center">
      <div className="rounded-full bg-muted p-4 mb-4">
        {type === "records" ? (
          <Archive className="h-8 w-8 text-muted-foreground" />
        ) : hasFilters ? (
          <Filter className="h-8 w-8 text-muted-foreground" />
        ) : (
          <Building2 className="h-8 w-8 text-muted-foreground" />
        )}
      </div>
      <h3 className="text-lg font-semibold mb-1">
        {type === "records"
          ? hasFilters ? "No matching records" : `No closed ${OP} yet`
          : hasFilters ? `No matching ${OP}` : `No ${OP} yet`}
      </h3>
      <p className="text-sm text-muted-foreground mb-4">
        {type === "records"
          ? hasFilters
            ? "Try adjusting your filters."
            : "When you close an OKR it will appear here with its closing remarks."
          : hasFilters
            ? "Try adjusting your filters to see more results."
            : "Get started by creating company or team OKRs."}
      </p>
    </div>
  );
}
