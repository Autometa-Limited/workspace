import { describe, it, expect } from "vitest";
import { scopeKeyResultsToTeams } from "../tasks";

type KR = { id: string; type: "company" | "team"; team_id?: string };

const krs: KR[] = [
  { id: "c1", type: "company" }, // company KR, no team
  { id: "sys", type: "team", team_id: "systems" },
  { id: "fin", type: "team", team_id: "finance" },
  { id: "hr", type: "team", team_id: "hr" },
];

describe("scopeKeyResultsToTeams", () => {
  it("keeps only team KRs for the selected teams (the bulk-assign bug)", () => {
    const out = scopeKeyResultsToTeams(krs, new Set(["systems"]));
    const ids = out.map((k) => k.id).sort();
    // company always + systems only; finance/hr dropped
    expect(ids).toEqual(["c1", "sys"]);
  });

  it("unions across multiple selected teams", () => {
    const out = scopeKeyResultsToTeams(krs, new Set(["systems", "finance"]));
    expect(out.map((k) => k.id).sort()).toEqual(["c1", "fin", "sys"]);
  });

  it("always keeps company KRs even with no team selected", () => {
    const out = scopeKeyResultsToTeams(krs, new Set());
    expect(out.map((k) => k.id)).toEqual(["c1"]);
  });

  it("keeps a team KR that has no team_id (defensive)", () => {
    const weird: KR[] = [{ id: "x", type: "team" }];
    expect(scopeKeyResultsToTeams(weird, new Set(["systems"]))).toHaveLength(1);
  });
});
