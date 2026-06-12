import type { Organization, OrgFeature } from "@/lib/actions/organizations";
import { DEFAULT_HATS, type Hat } from "@/lib/types/task-roles";

export type { Organization, OrgFeature };

/**
 * The org-level hat list: the org's custom set if it defined one, otherwise the
 * built-in DEFAULT_HATS. Empty/blank lists fall back to the defaults so an org
 * can never end up with zero hats by accident.
 */
export function orgHats(org: Organization | null | undefined): Hat[] {
  const list = org?.settings?.hats as Hat[] | undefined;
  return list && list.length > 0 ? list : DEFAULT_HATS;
}

/**
 * Effective hats for a task's team: the team's override list if present,
 * otherwise the org list (which itself falls back to the defaults). A null
 * team resolves to the org list.
 */
export function teamHatsList(
  org: Organization | null | undefined,
  teamId: string | null | undefined,
): Hat[] {
  if (teamId) {
    const map = org?.settings?.teamHats as
      | Record<string, Hat[]>
      | undefined;
    const t = map?.[teamId];
    if (t && t.length > 0) return t;
  }
  return orgHats(org);
}

export function orgHasFeature(
  org: Organization | null | undefined,
  feature: OrgFeature,
): boolean {
  return org?.settings?.features?.includes(feature) ?? false;
}

/**
 * Modules an org can configure in Settings → Modules. The canonical label
 * (the array value) is what the code uses everywhere — routes, tables, and
 * queries never change. Per org, each module can be:
 *   - enabled / disabled  (settings.disabledModules — absent = enabled)
 *   - renamed             (settings.aliases — absent = canonical label)
 * Both are presentation-only; stored data is untouched. Add an entry here to
 * make a section configurable.
 */
export const CONFIGURABLE_MODULES = [
  "Dashboard",
  "Board",
  "Backlog",
  "Sprints",
  "OKRs",
  "Tasks",
  "Standups",
  "Retros",
  "Blockers",
  "Periods",
  "KPIs",
  "Insights",
  "Docs",
] as const;

export type ConfigurableModule = (typeof CONFIGURABLE_MODULES)[number];

/**
 * Delivery-system modules that are OPT-IN per team (default OFF). Unlike
 * CONFIGURABLE_MODULES (org-wide, default-on blacklist), these only appear on
 * a task when that task's team has explicitly turned them on in
 * Settings → Modules → Delivery. `key` is the stored canonical token; `label`
 * is what the toggle UI shows.
 */
export const TEAM_OPT_IN_MODULES = [
  { key: "Hats", label: "Hats / Roles" },
  { key: "Delivery", label: "Delivery context" },
] as const;

export type TeamOptInModule = (typeof TEAM_OPT_IN_MODULES)[number]["key"];

/**
 * Reserved teamModules key for ORG-WIDE opt-in. When a module key is listed
 * under this scope it's on for every team in the org; per-team entries add to
 * (never override) it. Lets an org turn Hats on once for everyone, or just for
 * select teams.
 */
export const ORG_MODULE_SCOPE = "__org__";

/**
 * Is a delivery opt-in module (Hats / Delivery) turned on for a task's team?
 * Default-OFF. On when the module is enabled org-wide (ORG_MODULE_SCOPE) OR for
 * this specific team. A null team only sees it via the org-wide switch.
 */
export function orgTeamModuleEnabled(
  org: Organization | null | undefined,
  teamId: string | null | undefined,
  moduleKey: TeamOptInModule,
): boolean {
  const map = org?.settings?.teamModules as
    | Record<string, string[]>
    | undefined;
  if (map?.[ORG_MODULE_SCOPE]?.includes(moduleKey)) return true;
  if (!teamId) return false;
  return map?.[teamId]?.includes(moduleKey) ?? false;
}

/**
 * Renamable FIELD labels within a module (the "elements" of a chunk). Stored
 * in settings.aliases under a namespaced key `"<Module>.<Field>"` so they
 * never collide with the module-level keys. e.g. an org can rename the Tasks
 * module's "Assignee" field to "Problem Solver".
 */
export const MODULE_FIELDS: Record<string, string[]> = {
  Tasks: ["Title", "Description", "Status", "Priority", "Assignee", "Reporter"],
  Sprints: ["Name", "Status", "Start date", "End date", "Goals"],
  OKRs: ["Objective", "Owner", "Status", "Period"],
  Standups: ["Date", "Mood", "Yesterday", "Today", "Blockers"],
  Retros: ["Title", "Date", "Team"],
  Blockers: ["Title", "Description", "Priority", "Status", "Owner"],
  Periods: ["Name", "Type", "Start date", "End date"],
  KPIs: ["Name", "Target", "Current", "Unit", "Status"],
  Board: ["Status", "Assignee", "Priority"],
  Backlog: ["Title", "Status", "Priority"],
};

/** Resolve a field's display label for a module ("Assignee" -> "Problem Solver"). */
export function orgFieldAlias(
  org: Organization | null | undefined,
  module: string,
  field: string,
): string {
  const aliases = org?.settings?.aliases as
    | Record<string, string>
    | undefined;
  const v = aliases?.[`${module}.${field}`];
  return v && v.trim() ? v : field;
}

/**
 * Resolve the display label for a canonical module in a given org. Returns the
 * org's alias when set and non-empty, otherwise the canonical label.
 */
export function orgAlias(
  org: Organization | null | undefined,
  canonical: string,
): string {
  const aliases = org?.settings?.aliases as
    | Record<string, string>
    | undefined;
  const v = aliases?.[canonical];
  return v && v.trim() ? v : canonical;
}

/**
 * Is a module enabled for this org? Default-on: a module is enabled unless it
 * is explicitly listed in settings.disabledModules. (Default-on so existing
 * orgs with no config keep every section.)
 */
export function orgModuleEnabled(
  org: Organization | null | undefined,
  canonical: string,
): boolean {
  const disabled = org?.settings?.disabledModules as string[] | undefined;
  return !(disabled?.includes(canonical) ?? false);
}
