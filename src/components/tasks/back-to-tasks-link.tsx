"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOrgConfig } from "@/contexts/org-config-context";

/** "Back to <Tasks alias>" link for the task detail header. */
export function BackToTasksLink({ href }: { href: string }) {
  const { plural } = useOrgConfig();
  return (
    <Link href={href}>
      <Button variant="ghost" size="sm" className="shrink-0">
        <ArrowLeft className="h-4 w-4 sm:mr-2" />
        <span className="hidden sm:inline">Back to {plural("Tasks")}</span>
      </Button>
    </Link>
  );
}
