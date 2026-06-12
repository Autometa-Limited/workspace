import { cn } from "@/lib/utils";

/**
 * Shared workspace typography — define the heading styles ONCE here and reuse
 * them everywhere instead of hardcoding the same Tailwind classes per screen.
 * Colors/sizes are design-token classes so they respect the active theme.
 */

/**
 * Display — the large hero headline. Deliberately a <div> (not h1-h6) so the
 * per-theme heading-font rule in globals.css can't restyle/shrink it; it stays
 * large and consistent across every theme.
 */
export function Display({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "text-5xl font-bold leading-[1.04] tracking-tight sm:text-6xl",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * SectionLabel — the small uppercase label above a card grid or a sidebar
 * section ("Favorites", "Pages", "Teamspaces", …).
 */
export function SectionLabel({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "text-xs font-bold uppercase tracking-wide text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}
