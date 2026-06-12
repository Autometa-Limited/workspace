"use client";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { usePresence } from "@/contexts/presence-context";

// Notion-style overlapping avatar cluster shown in the page header.
// Pulls a deterministic hue per name so the fallback initials read as
// distinct colored circles (matches the Notion reference where every
// avatar has its own pastel background).

interface Member {
  id: string;
  name: string;
}

export function AvatarStack({
  members,
  currentUserId,
  maxVisible = 4,
}: {
  members: Member[];
  currentUserId?: string;
  maxVisible?: number;
}) {
  const { isOnline } = usePresence();

  if (!members || members.length === 0) return null;

  // Ordering: current viewer first (so the ring around "you" is obvious),
  // then everyone else who's currently online, then everyone else.
  // With presence active this pushes active members into the visible
  // cluster and leaves offline members for the overflow popover — makes
  // the avatar row read as "who's here right now".
  const ordered = [...members].sort((a, b) => {
    if (a.id === currentUserId) return -1;
    if (b.id === currentUserId) return 1;
    const aOn = isOnline(a.id);
    const bOn = isOnline(b.id);
    if (aOn !== bOn) return aOn ? -1 : 1;
    return 0;
  });

  const visible = ordered.slice(0, maxVisible);
  const overflow = ordered.slice(maxVisible);

  return (
    <div className="flex items-center">
      <div className="flex -space-x-2">
        {visible.map((m) => {
          const isSelf = m.id === currentUserId;
          const online = isOnline(m.id);
          return (
            <span key={m.id} className="relative inline-block">
              <Avatar
                title={
                  isSelf
                    ? `${m.name} (you)${online ? " • online" : ""}`
                    : `${m.name}${online ? " • online" : ""}`
                }
                className={cn(
                  "h-8 w-8 border-2 border-background transition-transform hover:z-10 hover:scale-110",
                  isSelf && "ring-1 ring-primary/80 ring-offset-0",
                )}
              >
                <AvatarFallback
                  className={cn("text-xs font-medium", fallbackColor(m.name))}
                >
                  {initials(m.name)}
                </AvatarFallback>
              </Avatar>
              {online && (
                <span className="absolute bottom-0 right-0 block h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-background" />
              )}
            </span>
          );
        })}
      </div>
      {overflow.length > 0 && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              title={`${overflow.length} more`}
              className="ml-2 h-8 rounded-full px-2 text-xs font-medium text-muted-foreground tabular-nums hover:text-foreground hover:bg-muted/60 transition-colors"
            >
              +{overflow.length}
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className="w-64 p-1 max-h-80 overflow-y-auto"
          >
            <div className="px-2 py-1.5 text-[11px] font-medium text-muted-foreground/70 uppercase tracking-wide">
              Members
            </div>
            {overflow.map((m) => {
              const online = isOnline(m.id);
              return (
                <div
                  key={m.id}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-sm hover:bg-muted/60 transition-colors"
                >
                  <span className="relative inline-block">
                    <Avatar className="h-7 w-7 shrink-0">
                      <AvatarFallback
                        className={cn(
                          "text-xs font-medium",
                          fallbackColor(m.name),
                        )}
                      >
                        {initials(m.name)}
                      </AvatarFallback>
                    </Avatar>
                    {online && (
                      <span className="absolute bottom-0 right-0 block h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-background" />
                    )}
                  </span>
                  <span className="text-sm truncate flex-1">{m.name}</span>
                  {online && (
                    <span className="text-[10px] uppercase tracking-wide text-emerald-600 dark:text-emerald-400 font-medium">
                      online
                    </span>
                  )}
                </div>
              );
            })}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

function initials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// 10-slot pastel palette hashed by name so each person keeps the same
// fallback color across sessions/renders. Low saturation so the ring
// around the current-user avatar still reads clearly as the accent.
const PALETTE = [
  "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200",
  "bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-200",
  "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200",
  "bg-lime-100 text-lime-800 dark:bg-lime-950/60 dark:text-lime-200",
  "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200",
  "bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-200",
  "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200",
  "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200",
  "bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-200",
  "bg-pink-100 text-pink-800 dark:bg-pink-950/60 dark:text-pink-200",
];

function fallbackColor(name: string): string {
  let h = 0;
  for (let i = 0; i < (name || "").length; i += 1) {
    h = (h + name.charCodeAt(i)) | 0;
  }
  return PALETTE[Math.abs(h) % PALETTE.length];
}
