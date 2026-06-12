"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown, Building2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { Organization } from "@/lib/actions/organizations";
import { getFirstVisibleTeamSlugInOrg } from "@/lib/actions/teams";

interface OrgSwitcherProps {
  organizations: Organization[];
  currentOrg: Organization | null;
  orgSlug?: string;
}

export function OrgSwitcher({ organizations, currentOrg, orgSlug }: OrgSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const router = useRouter();

  const handleSelect = async (org: Organization) => {
    if (org.slug === orgSlug) {
      setOpen(false);
      return;
    }

    // Prefer landing on the new org's first visible team board. Path segments
    // from the source org (team slugs, page IDs, entity IDs) are org-scoped
    // and would 404 in the target. If the user has no visible team in the
    // target org, fall back to org root.
    setSwitching(true);
    setOpen(false);
    try {
      const teamSlug = await getFirstVisibleTeamSlugInOrg(org.id);
      const target = teamSlug
        ? `/org/${org.slug}/team/${teamSlug}/board`
        : `/org/${org.slug}`;
      router.push(target);
    } finally {
      setSwitching(false);
    }
  };

  // If only one org, just show the name (no dropdown)
  if (organizations.length <= 1) {
    return (
      <div className="flex h-16 items-center px-6">
        <span className="text-xl font-bold text-sidebar-primary">
          {currentOrg?.name?.toUpperCase() || "AUTOMETA"}
        </span>
      </div>
    );
  }

  return (
    <div className="flex h-16 items-center px-4">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            role="combobox"
            aria-expanded={open}
            className="w-full justify-between px-2 hover:bg-sidebar-accent"
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-7 w-7 items-center justify-center rounded bg-sidebar-primary text-sidebar-primary-foreground">
                <Building2 className="h-4 w-4" />
              </div>
              <span className="font-semibold truncate">
                {currentOrg?.name || "Select org"}
              </span>
            </div>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[220px] p-1" align="start">
          <div className="space-y-1">
            {organizations.map((org) => (
              <button
                key={org.id}
                onClick={() => handleSelect(org)}
                disabled={switching}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-2 text-sm transition-colors",
                  org.slug === orgSlug
                    ? "bg-accent text-accent-foreground"
                    : "hover:bg-accent/50"
                )}
              >
                <div className="flex h-6 w-6 items-center justify-center rounded bg-primary/10">
                  <Building2 className="h-3 w-3" />
                </div>
                <span className="flex-1 truncate text-left">{org.name}</span>
                {org.slug === orgSlug && (
                  <Check className="h-4 w-4 text-primary" />
                )}
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
