"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Users } from "lucide-react";

interface Team {
  id: string;
  name: string;
  slug: string;
}

interface TeamSelectorProps {
  teams: Team[];
  currentTeamSlug?: string;
  currentTeamId?: string | null;
  orgSlug: string;
  basePath?: string; // e.g., "board", "backlog", "sprints" - for URL navigation
  showAllOption?: boolean; // Show "All Teams" option
  onTeamChange?: (teamId: string | null) => void; // For client-side filtering
  storageKey?: string; // Cookie key for persistence
}

// Cookie helpers
function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : null;
}

function setCookie(name: string, value: string, days: number = 30) {
  if (typeof document === "undefined") return;
  const expires = new Date(Date.now() + days * 864e5).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/`;
}

export function TeamSelector({
  teams,
  currentTeamSlug,
  currentTeamId,
  orgSlug,
  basePath,
  showAllOption = false,
  onTeamChange,
  storageKey,
}: TeamSelectorProps) {
  const router = useRouter();
  const [initialized, setInitialized] = useState(false);

  // Initialize from cookie on mount
  useEffect(() => {
    if (storageKey && onTeamChange && !initialized) {
      const savedValue = getCookie(storageKey);
      if (savedValue && savedValue !== "all") {
        // Verify the saved team still exists
        const teamExists = teams.some((t) => t.id === savedValue);
        if (teamExists) {
          onTeamChange(savedValue);
        }
      }
      setInitialized(true);
    }
  }, [storageKey, onTeamChange, teams, initialized]);

  if (teams.length === 0) {
    return null;
  }

  // Determine current value
  const currentValue = showAllOption
    ? currentTeamId || "all"
    : currentTeamSlug || teams[0]?.slug;

  const handleChange = (value: string) => {
    // Save to cookie if storageKey provided
    if (storageKey) {
      setCookie(storageKey, value);
    }

    if (showAllOption && onTeamChange) {
      // Client-side filtering mode
      onTeamChange(value === "all" ? null : value);
    } else if (basePath) {
      // URL navigation mode
      router.push(`/org/${orgSlug}/team/${value}/${basePath}`);
    }
  };

  // Get display name for current selection
  const getDisplayName = () => {
    if (showAllOption && (!currentTeamId || currentTeamId === "all")) {
      return "All Teams";
    }
    const team = teams.find((t) =>
      showAllOption ? t.id === currentTeamId : t.slug === currentTeamSlug,
    );
    return team?.name || "Select Team";
  };

  return (
    <Select value={currentValue} onValueChange={handleChange}>
      <SelectTrigger className="w-auto min-w-[120px] sm:min-w-[180px] bg-background">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Users className="h-4 w-4 text-muted-foreground shrink-0" />
          <SelectValue>
            <span className="truncate max-w-[80px] sm:max-w-[140px]">{getDisplayName()}</span>
          </SelectValue>
        </div>
      </SelectTrigger>
      <SelectContent>
        {showAllOption && (
          <SelectItem value="all">
            <span className="font-medium">All Teams</span>
          </SelectItem>
        )}
        {teams.map((team) => (
          <SelectItem key={team.id} value={showAllOption ? team.id : team.slug}>
            {team.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
