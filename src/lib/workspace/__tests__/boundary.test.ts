import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Workspace boundary guard.
 *
 * Locks in the Phase 0 extraction boundary (see ../BOUNDARY.md): nothing inside
 * the workspace "box" may import OKR business logic, and notifications must go
 * through the local notify boundary (not the OKR action directly). If this test
 * fails, someone re-coupled the box to OKR — fix the import, don't relax the rule.
 */

const BOX_DIRS = ["src/components/workspace", "src/lib/workspace"];

// Importing any of these into the box re-couples it to OKR and blocks extraction.
const FORBIDDEN: { pattern: RegExp; why: string }[] = [
  { pattern: /@\/lib\/actions\/tasks/, why: "OKR tasks" },
  { pattern: /@\/lib\/actions\/sprints/, why: "OKR sprints" },
  { pattern: /@\/lib\/actions\/okrs/, why: "OKR objectives" },
  { pattern: /@\/lib\/actions\/kpis/, why: "OKR kpis" },
  { pattern: /@\/lib\/actions\/blockers/, why: "OKR blockers" },
  { pattern: /@\/lib\/actions\/pipelines/, why: "OKR pipelines" },
  { pattern: /@\/lib\/actions\/retros/, why: "OKR retros" },
  { pattern: /@\/lib\/actions\/standups/, why: "OKR standups" },
  { pattern: /@\/lib\/actions\/periods/, why: "OKR periods" },
  { pattern: /@\/lib\/actions\/teams/, why: "OKR teams (use passed-in user.team_ids)" },
  { pattern: /@\/lib\/core\//, why: "OKR core business logic" },
  {
    pattern: /@\/lib\/actions\/notifications/,
    why: "use @/lib/workspace/notify instead of the OKR notifications action",
  },
];

// notify.ts is the single sanctioned wrapper over the OKR notifications action.
const EXEMPT = new Set(["notify.ts"]);

function walk(dir: string): string[] {
  let out: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      // Test files aren't shipped and legitimately reference the OKR impl to
      // verify the notify wrapper delegates — they don't re-couple the box.
      if (name === "__tests__") continue;
      out = out.concat(walk(full));
    } else if (/\.(ts|tsx)$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

describe("workspace module boundary", () => {
  it("never imports OKR business logic (keeps the box extractable)", () => {
    const violations: string[] = [];

    for (const dir of BOX_DIRS) {
      for (const file of walk(dir)) {
        if (EXEMPT.has(file.split(/[\\/]/).pop()!)) continue;
        const src = readFileSync(file, "utf8");
        for (const { pattern, why } of FORBIDDEN) {
          if (pattern.test(src)) {
            violations.push(`${file} → forbidden import (${why})`);
          }
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });
});
