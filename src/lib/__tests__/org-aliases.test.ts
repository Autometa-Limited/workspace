import { describe, it, expect } from "vitest";
import {
  orgAlias,
  orgModuleEnabled,
  orgTeamModuleEnabled,
  orgHats,
  teamHatsList,
  ORG_MODULE_SCOPE,
  TEAM_OPT_IN_MODULES,
  type Organization,
} from "@/lib/types/organizations";
import { DEFAULT_HATS, slugifyHatKey, hatLabel } from "@/lib/types/task-roles";
import { singularize } from "@/contexts/org-config-context";

// Minimal Organization factory — only `settings` matters for these helpers.
function org(settings?: Organization["settings"]): Organization {
  return {
    id: "o1",
    name: "Test Org",
    slug: "test",
    logo_url: null,
    is_active: true,
    settings,
  };
}

describe("orgAlias", () => {
  it("returns the org's alias when set", () => {
    expect(orgAlias(org({ aliases: { Sprints: "Epics" } }), "Sprints")).toBe(
      "Epics",
    );
  });

  it("falls back to the canonical label when no alias", () => {
    expect(orgAlias(org({ aliases: {} }), "Sprints")).toBe("Sprints");
    expect(orgAlias(org(), "Sprints")).toBe("Sprints");
    expect(orgAlias(null, "Sprints")).toBe("Sprints");
  });

  it("treats blank/whitespace aliases as unset", () => {
    expect(orgAlias(org({ aliases: { Sprints: "   " } }), "Sprints")).toBe(
      "Sprints",
    );
  });

  it("does not leak one module's alias to another", () => {
    expect(orgAlias(org({ aliases: { Sprints: "Epics" } }), "Tasks")).toBe(
      "Tasks",
    );
  });
});

describe("orgModuleEnabled", () => {
  it("is enabled by default (no config = on)", () => {
    expect(orgModuleEnabled(org(), "Sprints")).toBe(true);
    expect(orgModuleEnabled(null, "Sprints")).toBe(true);
    expect(orgModuleEnabled(org({ disabledModules: [] }), "Sprints")).toBe(
      true,
    );
  });

  it("is disabled only when explicitly listed", () => {
    const o = org({ disabledModules: ["KPIs", "Retros"] });
    expect(orgModuleEnabled(o, "KPIs")).toBe(false);
    expect(orgModuleEnabled(o, "Retros")).toBe(false);
    expect(orgModuleEnabled(o, "Sprints")).toBe(true);
  });
});

describe("orgTeamModuleEnabled", () => {
  const TEAM = "team-1";
  const OTHER = "team-2";

  it("is OFF by default (no config, opt-in)", () => {
    expect(orgTeamModuleEnabled(org(), TEAM, "Hats")).toBe(false);
    expect(orgTeamModuleEnabled(null, TEAM, "Hats")).toBe(false);
    expect(
      orgTeamModuleEnabled(org({ teamModules: {} }), TEAM, "Delivery"),
    ).toBe(false);
  });

  it("is ON for a team that explicitly enabled the module", () => {
    const o = org({ teamModules: { [TEAM]: ["Hats"] } });
    expect(orgTeamModuleEnabled(o, TEAM, "Hats")).toBe(true);
    // not enabled for a different team or a different module
    expect(orgTeamModuleEnabled(o, OTHER, "Hats")).toBe(false);
    expect(orgTeamModuleEnabled(o, TEAM, "Delivery")).toBe(false);
  });

  it("org-wide scope enables the module for every team", () => {
    const o = org({ teamModules: { [ORG_MODULE_SCOPE]: ["Delivery"] } });
    expect(orgTeamModuleEnabled(o, TEAM, "Delivery")).toBe(true);
    expect(orgTeamModuleEnabled(o, OTHER, "Delivery")).toBe(true);
    // org-wide for one module doesn't leak to the other
    expect(orgTeamModuleEnabled(o, TEAM, "Hats")).toBe(false);
  });

  it("org-wide module shows even on a task with no team", () => {
    const o = org({ teamModules: { [ORG_MODULE_SCOPE]: ["Hats"] } });
    expect(orgTeamModuleEnabled(o, null, "Hats")).toBe(true);
    // team-only scope never shows on a null team
    const t = org({ teamModules: { [TEAM]: ["Hats"] } });
    expect(orgTeamModuleEnabled(t, null, "Hats")).toBe(false);
  });

  it("ORs org + team scope (union, never override)", () => {
    const o = org({
      teamModules: { [ORG_MODULE_SCOPE]: ["Hats"], [TEAM]: ["Delivery"] },
    });
    expect(orgTeamModuleEnabled(o, TEAM, "Hats")).toBe(true); // via org
    expect(orgTeamModuleEnabled(o, TEAM, "Delivery")).toBe(true); // via team
    expect(orgTeamModuleEnabled(o, OTHER, "Delivery")).toBe(false);
  });

  it("only declares Hats and Delivery as opt-in modules", () => {
    expect(TEAM_OPT_IN_MODULES.map((m) => m.key)).toEqual(["Hats", "Delivery"]);
  });
});

describe("orgHats", () => {
  it("falls back to the built-in defaults when unset/empty", () => {
    expect(orgHats(org())).toEqual(DEFAULT_HATS);
    expect(orgHats(null)).toEqual(DEFAULT_HATS);
    expect(orgHats(org({ hats: [] }))).toEqual(DEFAULT_HATS);
  });

  it("returns the org's custom list when set", () => {
    const hats = [{ key: "tech_lead", label: "Tech Lead" }];
    expect(orgHats(org({ hats }))).toEqual(hats);
  });
});

describe("teamHatsList", () => {
  const TEAM = "team-1";
  const OTHER = "team-2";
  const orgHatList = [{ key: "product_owner", label: "Product Owner" }];
  const teamHatList = [{ key: "tech_lead", label: "Tech Lead" }];

  it("inherits the org list when the team has no override", () => {
    const o = org({ hats: orgHatList });
    expect(teamHatsList(o, TEAM)).toEqual(orgHatList);
    expect(teamHatsList(o, null)).toEqual(orgHatList);
  });

  it("uses the team's override list when present", () => {
    const o = org({ hats: orgHatList, teamHats: { [TEAM]: teamHatList } });
    expect(teamHatsList(o, TEAM)).toEqual(teamHatList);
    // a different team still inherits the org list
    expect(teamHatsList(o, OTHER)).toEqual(orgHatList);
  });

  it("an empty override falls through to the org list", () => {
    const o = org({ hats: orgHatList, teamHats: { [TEAM]: [] } });
    expect(teamHatsList(o, TEAM)).toEqual(orgHatList);
  });

  it("with no org list, resolves to the built-in defaults", () => {
    expect(teamHatsList(org(), TEAM)).toEqual(DEFAULT_HATS);
  });
});

describe("hatLabel", () => {
  it("resolves a key to its label in the default registry", () => {
    expect(hatLabel("product_owner")).toBe("Product Owner");
    expect(hatLabel("qa")).toBe("Manual QA / Reviewer");
  });

  it("resolves against a custom list when given one", () => {
    const hats = [{ key: "tech_lead", label: "Tech Lead" }];
    expect(hatLabel("tech_lead", hats)).toBe("Tech Lead");
  });

  it("falls back to the raw key when unknown", () => {
    expect(hatLabel("ghost")).toBe("ghost");
    expect(hatLabel("product_owner", [])).toBe("product_owner");
  });
});

describe("slugifyHatKey", () => {
  it("lowercases and underscores non-alphanumerics", () => {
    expect(slugifyHatKey("Tech Lead")).toBe("tech_lead");
    expect(slugifyHatKey("Manual QA / Reviewer")).toBe("manual_qa_reviewer");
  });

  it("de-dupes against taken keys", () => {
    expect(slugifyHatKey("Tech Lead", ["tech_lead"])).toBe("tech_lead_2");
    expect(slugifyHatKey("Tech Lead", ["tech_lead", "tech_lead_2"])).toBe(
      "tech_lead_3",
    );
  });

  it("falls back to 'hat' for an empty/symbol-only label", () => {
    expect(slugifyHatKey("  ")).toBe("hat");
    expect(slugifyHatKey("***")).toBe("hat");
  });
});

describe("singularize", () => {
  it("strips a trailing s", () => {
    expect(singularize("Sprints")).toBe("Sprint");
    expect(singularize("Tasks")).toBe("Task");
    expect(singularize("OKRs")).toBe("OKR");
    expect(singularize("KPIs")).toBe("KPI");
    expect(singularize("Epics")).toBe("Epic");
  });

  it("handles -ies plurals", () => {
    expect(singularize("Stories")).toBe("Story");
  });

  it("leaves -ss and non-plurals alone", () => {
    expect(singularize("Progress")).toBe("Progress");
    expect(singularize("Backlog")).toBe("Backlog");
    expect(singularize("")).toBe("");
  });
});
