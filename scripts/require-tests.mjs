#!/usr/bin/env node
/**
 * Pre-push gate: every changed logic file must have a dedicated test.
 *
 * "No work without a test" — for each source file being pushed that contains
 * real logic (src/lib | src/hooks | src/app/api/mcp, excluding types/index/
 * wrappers), there must be a `<name>.test.ts` that actually IMPORTS it. Import-
 * verified so a same-named test in another folder doesn't count. Blocks the push
 * (exit 1) and lists the offenders if any are missing.
 *
 * Bypass for a genuine emergency: `git push --no-verify` (use sparingly).
 */
import { execSync } from "node:child_process";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";

const SCAN = ["src/lib", "src/hooks", "src/app/api/mcp"];
const EXCLUDES = ["/supabase/", "/stores/", "/constants/"];
const posix = (f) => f.replace(/\\/g, "/");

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
function resolveImport(testFile, spec) {
  let base;
  if (spec.startsWith("@/")) base = "src/" + spec.slice(2);
  else if (spec.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(testFile), spec));
  else return null;
  for (const cand of [base + ".ts", base + ".tsx", base + "/index.ts"]) {
    if (existsSync(cand)) return cand;
  }
  return null;
}
// source file (posix) -> true if some test imports it
function importedByAnyTest() {
  const set = new Set();
  for (const root of ["src", "tests"]) {
    for (const tf of walkTs(root)) {
      if (!/\.test\.tsx?$/.test(tf)) continue;
      const code = readFileSync(tf, "utf8");
      for (const m of code.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)) {
        const src = resolveImport(tf, m[1]);
        if (src) set.add(src);
      }
    }
  }
  return set;
}
function isLogicFile(f) {
  if (!/^src\/.+\.tsx?$/.test(f)) return false;
  if (/\.test\.tsx?$/.test(f) || /\.d\.ts$/.test(f) || f.includes("__tests__")) return false;
  if (f.includes("/types/") || /\/types\.ts$/.test(f) || /\/index\.ts$/.test(f)) return false;
  if (EXCLUDES.some((x) => f.includes(x))) return false;
  return SCAN.some((r) => f.startsWith(r + "/"));
}

// commits being pushed: prefer upstream..HEAD, fall back to origin/main..HEAD
function changedFiles() {
  let range = "origin/main..HEAD";
  try {
    const up = execSync("git rev-parse --abbrev-ref @{u}", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    if (up) range = `${up}..HEAD`;
  } catch {
    /* no upstream — compare to origin/main */
  }
  let out = "";
  try {
    out = execSync(`git diff --name-only --diff-filter=d ${range}`, { encoding: "utf8" });
  } catch {
    out = execSync("git diff --name-only --diff-filter=d HEAD~1..HEAD", { encoding: "utf8" });
  }
  return [...new Set(out.split(/\r?\n/).map((s) => posix(s.trim())).filter(Boolean))];
}

const tested = importedByAnyTest();
const offenders = changedFiles().filter(isLogicFile).filter((f) => !tested.has(f));

if (offenders.length) {
  console.error("\n\x1b[31m✗ push blocked — these changed logic files have no test that imports them:\x1b[0m");
  for (const f of offenders) console.error(`    • ${f}`);
  console.error(
    "\nWrite a <name>.test.ts that imports the file (see existing tests / the\n" +
      "whack-a-mole skill). Emergency bypass: git push --no-verify\n",
  );
  process.exit(1);
}
console.log("\x1b[32m✔ every changed logic file has a test.\x1b[0m");
