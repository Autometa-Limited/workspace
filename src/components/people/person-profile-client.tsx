"use client";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ActivityHeatmap } from "./activity-heatmap";
import { ROLE_CONFIG } from "@/lib/types/roles";

interface PersonProfileClientProps {
  person: {
    id: string;
    name: string;
    email: string;
    role: string;
    job_title: string | null;
    is_active: boolean;
    is_on_leave: boolean;
    teams: { id: string; name: string }[];
  };
  activeDates: string[];
  leaveDates: string[];
  isOwnProfile: boolean;
  orgSlug: string;
}

const AVATAR_COLORS = [
  "bg-info",
  "bg-purple-500",
  "bg-success",
  "bg-brand",
  "bg-pink-500",
  "bg-teal-500",
  "bg-destructive",
  "bg-indigo-500",
];

function getAvatarColor(name: string) {
  return AVATAR_COLORS[name.charCodeAt(0) % AVATAR_COLORS.length];
}

export function PersonProfileClient({
  person,
  activeDates,
  leaveDates,
  isOwnProfile,
}: PersonProfileClientProps) {
  const roleLabel =
    ROLE_CONFIG[person.role as keyof typeof ROLE_CONFIG]?.label || person.role;

  const initials = person.name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start gap-4">
        <Avatar className="h-16 w-16">
          <AvatarFallback
            className={`${getAvatarColor(person.name)} text-white text-xl font-semibold`}
          >
            {initials}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold">{person.name}</h1>
            {isOwnProfile && (
              <Badge variant="outline" className="text-xs">
                You
              </Badge>
            )}
            {person.is_on_leave && (
              <Badge variant="secondary" className="text-xs">
                On Leave
              </Badge>
            )}
            {!person.is_active && (
              <Badge variant="destructive" className="text-xs">
                Inactive
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            {person.job_title || roleLabel}
          </p>
          <p className="text-xs text-muted-foreground">{person.email}</p>
        </div>
      </div>

      {/* Teams */}
      {person.teams.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
            Teams
          </p>
          <div className="flex flex-wrap gap-1.5">
            {person.teams.map((t) => (
              <Badge key={t.id} variant="secondary" className="text-xs">
                {t.name}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* Activity Heatmap */}
      <div className="rounded-xl border bg-card p-5">
        <p className="text-sm font-semibold mb-4">Activity</p>
        <ActivityHeatmap activeDates={activeDates} leaveDates={leaveDates} />
      </div>
    </div>
  );
}
