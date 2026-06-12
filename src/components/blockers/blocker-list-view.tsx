"use client";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import {
  BlockerWithRelations,
  BLOCKER_STATUS_CONFIG,
  BLOCKER_PRIORITY_CONFIG,
  getBlockerAge,
  getResolutionDeadline,
} from "@/lib/types/blockers";
import { archiveBlocker } from "@/lib/actions/blockers";
import { Archive, Clock, Calendar, AlertTriangle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useOrgConfig } from "@/contexts/org-config-context";

interface BlockerListViewProps {
  blockers: BlockerWithRelations[];
  orgSlug: string;
}

export function BlockerListView({ blockers, orgSlug }: BlockerListViewProps) {
  const { singular } = useOrgConfig();
  const B = singular("Blockers");
  if (blockers.length === 0) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center h-48">
          <p className="text-muted-foreground">No {B.toLowerCase()}s found</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      {/* Mobile: stacked cards */}
      <div className="space-y-2 lg:hidden">
        {blockers.map((blocker) => (
          <BlockerMobileCard
            key={blocker.id}
            blocker={blocker}
            orgSlug={orgSlug}
          />
        ))}
      </div>

      {/* Desktop: table */}
      <Card className="hidden lg:block">
        <CardHeader className="py-3 px-4 border-b">
          <div className="flex items-center gap-4 text-xs font-medium text-muted-foreground uppercase tracking-wide">
            <span className="w-16">Priority</span>
            <span className="flex-1">{B}</span>
            <span className="w-24">Status</span>
            <span className="w-24">Team</span>
            <span className="w-20">Age</span>
            <span className="w-24">Due</span>
            <span className="w-28">Owner</span>
            <span className="w-8"></span>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {blockers.map((blocker) => (
            <BlockerListRow
              key={blocker.id}
              blocker={blocker}
              orgSlug={orgSlug}
            />
          ))}
        </CardContent>
      </Card>
    </>
  );
}

interface BlockerListRowProps {
  blocker: BlockerWithRelations;
  orgSlug: string;
}

function BlockerListRow({ blocker, orgSlug }: BlockerListRowProps) {
  const [archiving, setArchiving] = useState(false);
  const statusConfig = BLOCKER_STATUS_CONFIG[blocker.status];
  const priorityConfig = BLOCKER_PRIORITY_CONFIG[blocker.priority];
  const age = getBlockerAge(blocker.created_at);
  const deadline = getResolutionDeadline(blocker.target_resolution_date);
  const isResolved =
    blocker.status === "resolved" || blocker.status === "cancelled";

  async function handleArchive(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm("Archive this blocker? It will be hidden from all views."))
      return;
    setArchiving(true);
    await archiveBlocker(blocker.id);
  }

  return (
    <Link
      href={`/org/${orgSlug}/blockers/${blocker.id}`}
      className={cn(
        "flex items-center gap-4 px-4 py-3 border-b last:border-b-0 hover:bg-muted/50 transition-colors cursor-pointer",
        isResolved && "opacity-60",
      )}
    >
      {/* Priority */}
      <div className="w-16">
        <div className="flex items-center gap-2">
          <div
            className={cn(
              "h-2.5 w-2.5 rounded-full flex-shrink-0",
              priorityConfig.dotColor,
            )}
          />
          <Badge
            variant="outline"
            className={cn("text-xs", priorityConfig.color)}
          >
            {priorityConfig.label}
          </Badge>
        </div>
      </div>

      {/* Title */}
      <div className="flex-1 min-w-0">
        <p className="font-medium truncate hover:text-primary transition-colors">
          {blocker.title}
        </p>
        {blocker.description && (
          <p className="text-xs text-muted-foreground truncate">
            {blocker.description}
          </p>
        )}
      </div>

      {/* Status */}
      <div className="w-24">
        <Badge
          variant="secondary"
          className={cn("text-xs", statusConfig.color)}
        >
          {statusConfig.label}
        </Badge>
      </div>

      {/* Team */}
      <div className="w-24">
        {blocker.blocked_team ? (
          <span className="text-sm truncate">{blocker.blocked_team.name}</span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </div>

      {/* Age */}
      <div className="w-20">
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <Clock className="h-3 w-3" />
          <span>{age.label}</span>
        </div>
      </div>

      {/* Due Date */}
      <div className="w-24">
        {deadline ? (
          <div
            className={cn(
              "flex items-center gap-1 text-xs",
              deadline.isOverdue ? "text-red-500" : "text-muted-foreground",
            )}
          >
            <Calendar className="h-3 w-3" />
            <span>{deadline.label}</span>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </div>

      {/* Owner */}
      <div className="w-28">
        {blocker.owner ? (
          <div className="flex items-center gap-1.5">
            <Avatar className="h-6 w-6">
              <AvatarFallback className="text-[10px]">
                {blocker.owner.name.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <span className="text-xs truncate">
              {blocker.owner.name.split(" ")[0]}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1 text-xs text-amber-500">
            <AlertTriangle className="h-3 w-3" />
            <span>Unassigned</span>
          </div>
        )}
      </div>

      {/* Archive */}
      <div className="w-8">
        <button
          onClick={handleArchive}
          disabled={archiving}
          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          title="Archive blocker"
        >
          <Archive className="h-3.5 w-3.5" />
        </button>
      </div>
    </Link>
  );
}

function BlockerMobileCard({ blocker, orgSlug }: BlockerListRowProps) {
  const [archiving, setArchiving] = useState(false);
  const statusConfig = BLOCKER_STATUS_CONFIG[blocker.status];
  const priorityConfig = BLOCKER_PRIORITY_CONFIG[blocker.priority];
  const age = getBlockerAge(blocker.created_at);
  const deadline = getResolutionDeadline(blocker.target_resolution_date);
  const isResolved =
    blocker.status === "resolved" || blocker.status === "cancelled";

  async function handleArchive(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm("Archive this blocker? It will be hidden from all views."))
      return;
    setArchiving(true);
    await archiveBlocker(blocker.id);
  }

  return (
    <Link
      href={`/org/${orgSlug}/blockers/${blocker.id}`}
      className={cn(
        "block",
        isResolved && "opacity-60",
      )}
    >
      <Card className="p-3 hover:bg-muted/50 transition-colors">
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="flex-1 min-w-0">
            <p className="font-medium break-words">{blocker.title}</p>
            {blocker.description && (
              <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
                {blocker.description}
              </p>
            )}
          </div>
          <button
            onClick={handleArchive}
            disabled={archiving}
            className="p-1 -mr-1 -mt-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors flex-shrink-0"
            title="Archive blocker"
          >
            <Archive className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 mb-2">
          <div className="flex items-center gap-1.5">
            <div
              className={cn(
                "h-2 w-2 rounded-full flex-shrink-0",
                priorityConfig.dotColor,
              )}
            />
            <Badge
              variant="outline"
              className={cn("text-[10px]", priorityConfig.color)}
            >
              {priorityConfig.label}
            </Badge>
          </div>
          <Badge
            variant="secondary"
            className={cn("text-[10px]", statusConfig.color)}
          >
            {statusConfig.label}
          </Badge>
          {blocker.blocked_team && (
            <span className="text-[11px] text-muted-foreground">
              {blocker.blocked_team.name}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-3 text-muted-foreground">
            <div className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              <span>{age.label}</span>
            </div>
            {deadline && (
              <div
                className={cn(
                  "flex items-center gap-1",
                  deadline.isOverdue && "text-red-500",
                )}
              >
                <Calendar className="h-3 w-3" />
                <span>{deadline.label}</span>
              </div>
            )}
          </div>
          {blocker.owner ? (
            <div className="flex items-center gap-1.5">
              <Avatar className="h-5 w-5">
                <AvatarFallback className="text-[10px]">
                  {blocker.owner.name.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <span className="text-muted-foreground">
                {blocker.owner.name.split(" ")[0]}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1 text-amber-500">
              <AlertTriangle className="h-3 w-3" />
              <span>Unassigned</span>
            </div>
          )}
        </div>
      </Card>
    </Link>
  );
}
