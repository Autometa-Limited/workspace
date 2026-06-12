"use client";

/**
 * Per-org display config available to every client component under the org
 * layout. Right now it carries entity-label aliases (Settings → Modules) so
 * any component can render an org's chosen terminology instead of the
 * hardcoded canonical word — without each page fetching the org itself.
 *
 * `plural` / `singular` resolve a canonical module label (e.g. "Sprints") to
 * the org's alias, in the right grammatical number:
 *   - plural("Sprints")  -> "Epics"  (or "Sprints" if not renamed)
 *   - singular("Sprints") -> "Epic"  (or "Sprint" if not renamed)
 *
 * Presentation only — stored data, routes and queries keep canonical names.
 */

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { ORG_MODULE_SCOPE } from "@/lib/types/organizations";
import { DEFAULT_HATS, type Hat } from "@/lib/types/task-roles";

export function singularize(s: string): string {
  if (s.length <= 1) return s;
  if (/ies$/i.test(s)) return s.slice(0, -3) + "y"; // Stories -> Story
  if (/ss$/i.test(s)) return s; // Progress stays Progress
  if (/s$/i.test(s)) return s.slice(0, -1); // Sprints -> Sprint, OKRs -> OKR
  return s;
}

type TeamFieldAliases = Record<string, Record<string, string>>;

interface OrgConfigValue {
  aliases: Record<string, string>;
  disabledModules: string[];
  teamFieldAliases: TeamFieldAliases;
  /** Per-team opt-in delivery modules: teamId -> enabled keys. Default-off. */
  teamModules: Record<string, string[]>;
  /** Plural display label for a canonical module ("Sprints" -> "Epics"). */
  plural: (canonical: string) => string;
  /** Singular display label for a canonical module ("Sprints" -> "Epic"). */
  singular: (canonical: string) => string;
  /** Is a module enabled for this org? Default-on. */
  enabled: (canonical: string) => boolean;
  /**
   * Is a delivery opt-in module (Hats / Delivery) on for a given team?
   * Default-OFF — shows only when the task's team explicitly enabled it.
   */
  teamModuleEnabled: (moduleKey: string, teamId?: string | null) => boolean;
  /**
   * Effective hat list for a task's team: team override -> org list ->
   * built-in DEFAULT_HATS. Used to render the Hats panel.
   */
  resolveHats: (teamId?: string | null) => Hat[];
  /**
   * Display label for a field within a module, resolved for an optional team:
   * team override -> org Default (settings.aliases["Module.Field"]) -> canonical.
   * e.g. field("Tasks","Assignee", engTeamId) -> "Problem Solver".
   */
  field: (
    module: string,
    fieldCanonical: string,
    teamId?: string | null,
  ) => string;
}

const OrgConfigContext = createContext<OrgConfigValue | null>(null);

export function OrgConfigProvider({
  aliases,
  disabledModules = [],
  teamFieldAliases = {},
  teamModules = {},
  hats = DEFAULT_HATS,
  teamHats = {},
  children,
}: {
  aliases: Record<string, string>;
  disabledModules?: string[];
  teamFieldAliases?: TeamFieldAliases;
  teamModules?: Record<string, string[]>;
  hats?: Hat[];
  teamHats?: Record<string, Hat[]>;
  children: ReactNode;
}) {
  const value = useMemo<OrgConfigValue>(() => {
    const plural = (canonical: string) => {
      const a = aliases[canonical];
      return a && a.trim() ? a.trim() : canonical;
    };
    const field = (
      module: string,
      fieldCanonical: string,
      teamId?: string | null,
    ) => {
      const key = `${module}.${fieldCanonical}`;
      const team = teamId ? teamFieldAliases[teamId]?.[key] : undefined;
      if (team && team.trim()) return team.trim();
      const def = aliases[key];
      if (def && def.trim()) return def.trim();
      return fieldCanonical;
    };
    return {
      aliases,
      disabledModules,
      teamFieldAliases,
      teamModules,
      plural,
      singular: (c) => singularize(plural(c)),
      enabled: (c) => !disabledModules.includes(c),
      teamModuleEnabled: (moduleKey: string, teamId?: string | null) => {
        if (teamModules[ORG_MODULE_SCOPE]?.includes(moduleKey)) return true;
        return teamId
          ? (teamModules[teamId]?.includes(moduleKey) ?? false)
          : false;
      },
      resolveHats: (teamId?: string | null) => {
        if (teamId) {
          const t = teamHats[teamId];
          if (t && t.length > 0) return t;
        }
        return hats.length > 0 ? hats : DEFAULT_HATS;
      },
      field,
    };
  }, [aliases, disabledModules, teamFieldAliases, teamModules, hats, teamHats]);

  return (
    <OrgConfigContext.Provider value={value}>
      {children}
    </OrgConfigContext.Provider>
  );
}

/** Safe outside the provider too — falls back to canonical labels. */
export function useOrgConfig(): OrgConfigValue {
  return (
    useContext(OrgConfigContext) ?? {
      aliases: {},
      disabledModules: [],
      teamFieldAliases: {},
      teamModules: {},
      plural: (c) => c,
      singular: (c) => singularize(c),
      enabled: () => true,
      teamModuleEnabled: () => false,
      resolveHats: () => DEFAULT_HATS,
      field: (_m, f) => f,
    }
  );
}
