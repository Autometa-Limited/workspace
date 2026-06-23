#!/usr/bin/env node
/**
 * whack-a-mole — fast, targeted mutation testing.
 *
 * The full mutation suite is ~17k mutants / ~95h (every mutant re-runs the
 * whole vitest suite). This wrapper keeps it FAST by never mutating the whole
 * repo: it mutates only the file(s) you point at — or the files changed on your
 * branch — so a run is seconds-to-minutes, not days.
 *
 * Surviving mutants are the "moles": broken-code variants your tests did NOT
 * catch. Whack each one by adding a test that fails on it, then re-run.
 *
 * Usage:
 *   node scripts/whack-a-mole.mjs <file> [<file> ...]   # specific files
 *   node scripts/whack-a-mole.mjs --diff                # files changed vs main
 *   node scripts/whack-a-mole.mjs --staged              # staged files only
 *
 * Examples:
 *   node scripts/whack-a-mole.mjs src/lib/utils/markdown-detect.ts
 *   node scripts/whack-a-mole.mjs --diff
 */
import { execSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";

const REPORT = "reports/mutation/mutation.json";

function sh(cmd) {
  return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

// ── 1. Resolve which files to mutate ────────────────────────────────────────
function targetFiles(argv) {
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const explicit = argv.filter((a) => !a.startsWith("--"));
  if (explicit.length) return explicit;

  let changed = "";
  try {
    if (flags.has("--staged")) {
      changed = sh("git diff --name-only --cached");
    } else {
      // default --diff: unstaged + staged + vs merge-base with main
      const base = sh("git merge-base HEAD main").trim();
      changed = sh(`git diff --name-only ${base}`) + "\n" + sh("git diff --name-only");
    }
  } catch {
    /* not a git repo / no main — fall through to empty */
  }
  return [...new Set(changed.split(/\r?\n/))]
    .map((f) => f.trim())
    .filter(
      (f) =>
        f &&
        /^src\/.+\.tsx?$/.test(f) &&
        !/\.test\.tsx?$/.test(f) &&
        !/\.d\.ts$/.test(f) &&
        !f.includes("__tests__") &&
        existsSync(f),
    );
}

// ── 2. Run Stryker scoped to those files ────────────────────────────────────
function runStryker(files) {
  const mutateArg = files.map((f) => `"${f}"`).join(" ");
  console.log(`\n🔨 whack-a-mole: mutating ${files.length} file(s)\n` + files.map((f) => "   • " + f).join("\n") + "\n");
  try {
    execSync(`npx stryker run --mutate ${mutateArg} --reporters json,clear-text`, {
      stdio: "inherit",
    });
  } catch {
    // Stryker exits non-zero when below the break threshold — the report is
    // still written, so keep going and show the moles.
  }
}

// ── 3. Parse + pretty-print the surviving mutants (the moles) ────────────────
function showMoles() {
  if (!existsSync(REPORT)) {
    console.error(`\n✗ no report at ${REPORT} — did Stryker run?`);
    process.exit(1);
  }
  const report = JSON.parse(readFileSync(REPORT, "utf8"));
  let totalMoles = 0;
  let totalMutants = 0;
  let totalKilled = 0;

  for (const [file, data] of Object.entries(report.files)) {
    const src = data.source.split("\n");
    const moles = data.mutants.filter(
      (m) => m.status === "Survived" || m.status === "NoCoverage",
    );
    totalMutants += data.mutants.length;
    totalKilled += data.mutants.filter((m) => m.status === "Killed").length;
    if (!moles.length) continue;
    totalMoles += moles.length;

    console.log(`\n\x1b[1m🐹 ${file}\x1b[0m — ${moles.length} mole(s) still up`);
    const byLine = new Map();
    for (const m of moles) {
      const ln = m.location.start.line;
      if (!byLine.has(ln)) byLine.set(ln, []);
      byLine.get(ln).push(m);
    }
    for (const ln of [...byLine.keys()].sort((a, b) => a - b)) {
      const code = (src[ln - 1] || "").trim().slice(0, 72);
      console.log(`  \x1b[36mL${ln}\x1b[0m  ${code}`);
      for (const m of byLine.get(ln)) {
        const tag = m.status === "NoCoverage" ? "no-cov" : "survived";
        const repl = (m.replacement || "").replace(/\s+/g, " ").slice(0, 44);
        console.log(`        ↳ [${tag}] ${m.mutatorName}: ${repl}`);
      }
    }
  }

  const score = totalMutants ? ((totalKilled / totalMutants) * 100).toFixed(1) : "n/a";
  console.log(`\n\x1b[1m── score: ${score}%  |  ${totalKilled}/${totalMutants} killed  |  ${totalMoles} moles left ──\x1b[0m`);
  if (totalMoles === 0) {
    console.log("\x1b[32m✔ all moles whacked!\x1b[0m\n");
  } else {
    console.log(
      "Whack a mole: add a test that FAILS on the listed replacement, then re-run.\n" +
        "(Some moles are 'equivalent' — no input can tell original from mutant. Leave those\n" +
        " or annotate with `// Stryker disable next-line <mutator>`.)\n",
    );
  }
}

// ── main ────────────────────────────────────────────────────────────────────
const files = targetFiles(process.argv.slice(2));
if (!files.length) {
  console.error(
    "whack-a-mole: no target files.\n" +
      "  node scripts/whack-a-mole.mjs <file> [...]   # specific files\n" +
      "  node scripts/whack-a-mole.mjs --diff         # changed vs main\n" +
      "  node scripts/whack-a-mole.mjs --staged       # staged only",
  );
  process.exit(1);
}
runStryker(files);
showMoles();
