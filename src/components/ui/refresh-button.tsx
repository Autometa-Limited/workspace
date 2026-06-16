"use client";

import { useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A reusable refresh button: runs the given `onRefresh` inside a transition and
 * spins its icon while pending. Use anywhere a view needs a manual "reload this
 * list" affordance (e.g. router.refresh() of a server-fed list).
 */
export function RefreshButton({
  onRefresh,
  label = "Refresh",
  variant = "outline",
  size = "sm",
  className,
}: {
  onRefresh: () => void | Promise<void>;
  label?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  className?: string;
}) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={() => start(async () => { await onRefresh(); })}
      disabled={pending}
      className={className}
      aria-label={label}
    >
      <RefreshCw className={cn("h-3.5 w-3.5 mr-1", pending && "animate-spin")} />
      {label}
    </Button>
  );
}
