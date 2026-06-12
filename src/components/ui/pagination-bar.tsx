"use client";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/**
 * Build the list of page-size options for a given total.
 * - total ≤ 250: [10, 50, 100, 250]
 * - total >  250: [50, 100, 250, 500, 750, 1000, 1250, ...] capped at total
 */
export function getPageSizeOptions(total: number): number[] {
  if (total <= 0) return [];
  if (total <= 250) {
    return [10, 50, 100, 250].filter((n, i, arr) => {
      if (n >= total) {
        // include the first option that meets/exceeds total, drop the rest
        return arr.findIndex((x) => x >= total) === i;
      }
      return true;
    });
  }
  const options: number[] = [50, 100];
  let next = 250;
  while (next <= total) {
    options.push(next);
    next += 250;
  }
  // Include a "cap" option at total if not already there
  if (options[options.length - 1] !== total) {
    options.push(total);
  }
  return options;
}

interface PaginationBarProps {
  total: number;
  pageSize: number;
  onChange: (size: number) => void;
  className?: string;
  label?: string;
}

export function PaginationBar({
  total,
  pageSize,
  onChange,
  className,
  label,
}: PaginationBarProps) {
  const options = getPageSizeOptions(total);
  if (options.length <= 1) return null;

  const shown = Math.min(pageSize, total);

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-t pt-3 mt-3",
        className,
      )}
    >
      <div className="inline-flex items-center rounded-md border overflow-hidden">
        {options.map((n) => {
          const active = n === pageSize;
          return (
            <button
              key={n}
              type="button"
              onClick={() => onChange(n)}
              className={cn(
                "px-3 py-1 text-xs font-medium border-r last:border-r-0 transition-colors",
                active
                  ? "bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground hover:bg-muted",
              )}
            >
              {n}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span>
          Showing {shown} of {total}
          {label ? ` ${label}` : ""}
        </span>
        {pageSize < total && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={() => {
              const next = options.find((n) => n > pageSize) || total;
              onChange(next);
            }}
          >
            Load More
          </Button>
        )}
      </div>
    </div>
  );
}
