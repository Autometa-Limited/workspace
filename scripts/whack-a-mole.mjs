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
 *   node scripts/whack-a-mole.mjs                       # AUTO: every source file
 *                                                       #   that has a matching test
 *   node scripts/whack-a-mole.mjs <file> [<file> ...]   # specific files (fastest)
 *   node scripts/whack-a-mole.mjs --diff                # files changed vs main
 *   node scripts/whack-a-mole.mjs --staged              # staged files only
 *   node scripts/whack-a-mole.mjs --all                 # same as no-arg (explicit)
 *
 * AUTO mode self-maintains: it discovers in-scope files at runtime (any
 * src/{lib,hooks,app/api/mcp} *.ts whose basename has a matching *.test.ts),
 * so new files with tests are picked up automatically — no list to edit.
 * It is SLOW (many files × full suite per mutant); use it in CI / periodically.
 * For day-to-day work pass a file or --diff.
 *
 * Examples:
 *   node scripts/whack-a-mole.mjs src/lib/utils/markdown-detect.ts
 *   node scripts/whack-a-mole.mjs --diff
 */
import { execSync } from "node:child_process";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";

const REPORT = "reports/mutation/mutation.json";
const SCAN_ROOTS = ["src/lib", "src/hooks", "src/app/api/mcp"];

function sh(cmd) {
  return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

// Walk a dir, return all *.ts(x) paths (posix-style, repo-relative).
function walkTs(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.posix.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkTs(p));
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

// Is a source file in mutation scope? (has logic + has a matching test)
function inScope(f, testBasenames) {
  if (
    /\.test\.tsx?$/.test(f) ||
    /\.d\.ts$/.test(f) ||
    f.includes("__tests__") ||
    f.includes("/types/") ||
    /\/types\.ts$/.test(f) ||
    /\/index\.ts$/.test(f) ||
    f.includes("/supabase/")
  ) {
    return false;
  }
  const base = path.posix.basename(f).replace(/\.tsx?$/, "");
  return testBasenames.has(base);
}

// AUTO: discover every in-scope source file that has a matching test.
function autoDiscover() {
  const all = SCAN_ROOTS.flatMap(walkTs);
  const testBasenames = new Set(
    all
      .filter((f) => /\.test\.tsx?$/.test(f))
      .map((f) => path.posix.basename(f).replace(/\.test\.tsx?$/, "")),
  );
  // also pick up tests living under a top-level tests/ dir
  for (const f of walkTs("tests")) {
    if (/\.test\.tsx?$/.test(f)) {
      testBasenames.add(path.posix.basename(f).replace(/\.test\.tsx?$/, ""));
    }
  }
  return all.filter((f) => inScope(f, testBasenames)).sort();
}

// ── 1. Resolve which files to mutate ────────────────────────────────────────
function targetFiles(argv) {
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const explicit = argv.filter((a) => !a.startsWith("--"));
  if (explicit.length) return explicit;

  // Git-diff modes (fast, daily use).
  if (flags.has("--diff") || flags.has("--staged")) {
    let changed = "";
    try {
      if (flags.has("--staged")) {
        changed = sh("git diff --name-only --cached");
      } else {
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

  // AUTO (no args or --all): every in-scope source file that has a test.
  return autoDiscover();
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
const argv = process.argv.slice(2);
const isAuto = !argv.some((a) => !a.startsWith("--")) && !argv.includes("--diff") && !argv.includes("--staged");
const files = targetFiles(argv);
if (!files.length) {
  console.error(
    "whack-a-mole: no target files found.\n" +
      "  npm run whack                      # AUTO: all files with a test\n" +
      "  npm run whack -- <file> [...]      # specific files\n" +
      "  npm run whack -- --diff            # changed vs main\n" +
      "  npm run whack -- --staged          # staged only",
  );
  process.exit(1);
}
if (argv.includes("--list")) {
  console.log(`\nwhack-a-mole would mutate ${files.length} file(s):\n` + files.map((f) => "   • " + f).join("\n") + "\n");
  process.exit(0);
}
if (isAuto) {
  console.log(
    `\n⚠ AUTO mode: ${files.length} file(s) discovered (every source file with a matching test).\n` +
      `  This is SLOW — a full sweep re-runs the suite per mutant. For daily work\n` +
      `  use \`npm run whack -- <file>\` or \`--diff\`. Continuing…\n`,
  );
}
runStryker(files);
showMoles();
