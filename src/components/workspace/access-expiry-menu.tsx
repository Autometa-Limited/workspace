"use client";

import { useState } from "react";
import { Clock } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// Compact access-expiry control for a member row. Presets (7/30/90 days),
// a custom date, or "No expiry". Calls onChange(isoOrNull); the caller persists
// it (teamspace- or workspace-level) and updates its own state.
//
// Display: "Permanent" when null, else "Nd left" / "Expired".
function label(expiresAt: string | null): { text: string; expired: boolean } {
  if (!expiresAt) return { text: "Permanent", expired: false };
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return { text: "Expired", expired: true };
  const days = Math.ceil(ms / 86_400_000);
  if (days <= 1) return { text: "<1d left", expired: false };
  return { text: `${days}d left`, expired: false };
}

function inDays(n: number): string {
  return new Date(Date.now() + n * 86_400_000).toISOString();
}

export function AccessExpiryMenu({
  expiresAt,
  onChange,
  disabled,
}: {
  expiresAt: string | null;
  onChange: (iso: string | null) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState("");
  const { text, expired } = label(expiresAt);

  const pick = (iso: string | null) => {
    onChange(iso);
    setOpen(false);
    setCustom("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        className={cn(
          "inline-flex items-center gap-1 rounded px-2 py-1 text-xs transition-colors hover:bg-muted",
          expired
            ? "text-destructive"
            : expiresAt
              ? "text-foreground"
              : "text-muted-foreground",
        )}
        title="Access duration"
      >
        <Clock className="h-3.5 w-3.5" />
        {text}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-48 p-1">
        <div className="px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground/70">
          Access duration
        </div>
        {[
          { label: "7 days", days: 7 },
          { label: "30 days", days: 30 },
          { label: "90 days", days: 90 },
        ].map((p) => (
          <button
            key={p.days}
            type="button"
            onClick={() => pick(inDays(p.days))}
            className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
          >
            {p.label}
          </button>
        ))}
        <div className="mt-1 border-t px-2 py-1.5">
          <div className="mb-1 text-[11px] text-muted-foreground">
            Custom date
          </div>
          <div className="flex items-center gap-1">
            <input
              type="date"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              className="h-7 flex-1 rounded border border-input bg-transparent px-1.5 text-xs outline-none"
            />
            <button
              type="button"
              disabled={!custom}
              onClick={() => pick(new Date(`${custom}T23:59:59`).toISOString())}
              className="rounded bg-primary px-2 py-1 text-xs text-primary-foreground disabled:opacity-50"
            >
              Set
            </button>
          </div>
        </div>
        <div className="mt-1 border-t pt-1">
          <button
            type="button"
            onClick={() => pick(null)}
            className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
          >
            No expiry (permanent)
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
