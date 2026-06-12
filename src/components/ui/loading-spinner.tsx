"use client";

import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface LoadingSpinnerProps {
  className?: string;
  size?: "sm" | "md" | "lg";
  text?: string;
}

export function LoadingSpinner({ className, size = "md", text }: LoadingSpinnerProps) {
  const sizeClasses = {
    sm: "h-4 w-4",
    md: "h-8 w-8",
    lg: "h-12 w-12",
  };

  return (
    <div className={cn("flex flex-col items-center justify-center gap-3", className)}>
      <Loader2 className={cn("animate-spin text-primary", sizeClasses[size])} />
      {text && <p className="text-sm text-muted-foreground">{text}</p>}
    </div>
  );
}

interface PageLoadingProps {
  text?: string;
  children?: React.ReactNode;
}

export function PageLoading({ text = "Loading...", children }: PageLoadingProps) {
  return (
    <div className="relative">
      {/* Overlay with spinner */}
      <div className="absolute inset-0 flex items-center justify-center z-10 bg-background/50 min-h-[400px]">
        <LoadingSpinner size="lg" text={text} />
      </div>
      {/* Skeleton content behind */}
      <div className="opacity-30 pointer-events-none">
        {children}
      </div>
    </div>
  );
}
