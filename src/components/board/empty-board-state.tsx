"use client";

import Link from "next/link";
import { Columns3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOrgConfig } from "@/contexts/org-config-context";

interface EmptyBoardStateProps {
  orgSlug: string;
  teamSlug: string;
}

export function EmptyBoardState({ orgSlug, teamSlug }: EmptyBoardStateProps) {
  const { singular, plural } = useOrgConfig();
  const S = singular("Sprints");
  return (
    <div className="flex flex-col items-center justify-center h-[60vh] text-center">
      <div className="rounded-full bg-muted p-6 mb-6">
        <Columns3 className="h-12 w-12 text-muted-foreground" />
      </div>
      <h2 className="text-2xl font-semibold mb-2">No Active {S}</h2>
      <p className="text-muted-foreground mb-6 max-w-md">
        Start a {S.toLowerCase()} to see its {plural("Tasks").toLowerCase()} on
        the board. The board shows only {plural("Tasks").toLowerCase()} from the
        currently active {S.toLowerCase()}.
      </p>
      <div className="flex gap-3">
        <Button asChild variant="outline">
          <Link href={`/org/${orgSlug}/team/${teamSlug}/backlog`}>
            View {plural("Backlog")}
          </Link>
        </Button>
        <Button asChild>
          <Link href={`/org/${orgSlug}/team/${teamSlug}/sprints`}>
            Go to {plural("Sprints")}
          </Link>
        </Button>
      </div>
    </div>
  );
}
