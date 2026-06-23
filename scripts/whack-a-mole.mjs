#!/usr/bin/env node
/**
 * whack-a-mole — lightweight, self-contained mutation testing (no Stryker).
 *
 * Why this exists: Stryker is heavy — it copies the whole project to a sandbox
 * and re-runs the ENTIRE vitest suite per mutant (~17k mutants / ~95h here).
 * whack-a-mole replaces it with a tiny engine that:
 *   1. parses a source file with the TypeScript compiler (already a dep),
 *   2. generates mutants in-place (one operator change at a time),
 *   3. runs ONLY that file's own *.test.ts per mutant (not the whole suite),
 *   4. restores the file and reports the survivors ("moles").
 *
 * A surviving mutant = broken code your tests did NOT catch = a test gap (the
 * code itself is fine). Whack each by adding a test that fails on it.
 *
 * Tradeoff vs Stryker: fewer operators and a simpler model, but no sandbox, no
 * heavy dependency, and the per-file test scope makes it dramatically faster.
 *
 * Usage:
 *   node scripts/whack-a-mole.mjs                       # AUTO: every file with a test
 *   node scripts/whack-a-mole.mjs <file> [<file> ...]   # specific files (fastest)
 *   node scripts/whack-a-mole.mjs --diff                # files changed vs main
 *   node scripts/whack-a-mole.mjs --staged              # staged files only
 *   node scripts/whack-a-mole.mjs --list                # show targets, don't run
 */
import { execSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

// Mutation scope = code whose matching test is a UNIT test (fast, no DB). We
// scan lib + hooks + the MCP tools, and classify each file by its TEST, not its
// folder: a file is IN if its *.test.ts is a unit test, OUT if that test is an
// integration test (hits Supabase / the DB) — mutating integration-tested code
// just produces slow, flaky noise. This is self-maintaining: a new pure-logic
// file (incl. an MCP tool like normalize-args) with a unit test is auto-included;
// a new DB-backed handler with an integration test is auto-excluded — no list.
const SCAN_ROOTS = ["src/lib", "src/hooks", "src/app/api/mcp"];
// Path excludes for files that are wrappers/constants with no logic to mutate.
const SCOPE_EXCLUDES = ["/supabase/", "/stores/", "/constants/"];
// A test is "integration" if it leans on the DB/Supabase this many times.
const DB_MARKERS = /supabase|createClient|createAdmin|serviceRole|SUPABASE_|\.from\(/g;
const INTEGRATION_THRESHOLD = 6;
const VITEST_BIN = path.join("node_modules", ".bin", process.platform === "win32" ? "vitest.cmd" : "vitest");

function sh(cmd) {
  return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}
const posix = (f) => f.replace(/\\/g, "/");

// ── safety: never leave a mutated file behind ───────────────────────────────
// The engine mutates files in place. If the process is killed mid-run (Ctrl-C,
// TaskStop, crash) the per-file `finally` restore may not run, leaving a
// production file silently broken. We guard two ways:
//   1. refuse to mutate a file that already has uncommitted changes, and
//   2. restore the in-flight file on any abrupt exit.
let activeRestore = null; // { file, content } of the file currently mutated

function restoreActive() {
  if (activeRestore) {
    try {
      writeFileSync(activeRestore.file, activeRestore.content);
    } catch {
      /* best effort */
    }
    activeRestore = null;
  }
}
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) {
  process.on(sig, () => {
    restoreActive();
    console.error(`\n\x1b[33m⚠ whack-a-mole interrupted (${sig}) — restored in-flight file.\x1b[0m`);
    process.exit(130);
  });
}
process.on("uncaughtException", (err) => {
  restoreActive();
  console.error("\n\x1b[31m✗ whack-a-mole crashed — restored in-flight file.\x1b[0m\n", err);
  process.exit(1);
});

// True if the file has NO uncommitted changes (so it's safe to mutate+restore).
function gitClean(file) {
  try {
    return sh(`git status --porcelain -- "${file}"`).trim() === "";
  } catch {
    return true; // not a git repo — don't block
  }
}

// ── file discovery (same convention for daily + auto) ───────────────────────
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

// A test is integration (not mutation-suitable) if it leans on the DB heavily.
function isIntegrationTest(testFile) {
  try {
    const hits = (readFileSync(testFile, "utf8").match(DB_MARKERS) || []).length;
    return hits >= INTEGRATION_THRESHOLD;
  } catch {
    return false;
  }
}

// Resolve an import specifier from a test file to a repo-relative source path.
function resolveImport(testFile, spec) {
  let base;
  if (spec.startsWith("@/")) base = "src/" + spec.slice(2);
  else if (spec.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(posix(testFile)), spec));
  else return null; // node_modules
  for (const cand of [base, base + ".ts", base + ".tsx", base + "/index.ts"]) {
    if (existsSync(cand) && /\.tsx?$/.test(cand)) return cand;
  }
  return null;
}

// Map every source file to the tests that IMPORT it (precise — no basename
// collisions). Cached: built once per process. Value = { unit: [paths], any: bool }.
let _coverage = null;
function coverage() {
  if (_coverage) return _coverage;
  const map = new Map();
  for (const root of ["src", "tests"]) {
    for (const tf of walkTs(root)) {
      if (!/\.test\.tsx?$/.test(tf)) continue;
      const integ = isIntegrationTest(tf);
      const code = readFileSync(tf, "utf8");
      const specs = [...code.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)].map((m) => m[1]);
      for (const s of new Set(specs)) {
        const src = resolveImport(tf, s);
        if (!src) continue;
        if (!map.has(src)) map.set(src, []);
        map.get(src).push({ test: tf, integ });
      }
    }
  }
  _coverage = map;
  return map;
}

function inScope(f) {
  if (
    /\.test\.tsx?$/.test(f) ||
    /\.d\.ts$/.test(f) ||
    f.includes("__tests__") ||
    f.includes("/types/") ||
    /\/types\.ts$/.test(f) ||
    /\/index\.ts$/.test(f) ||
    SCOPE_EXCLUDES.some((x) => f.includes(x))
  ) {
    return false;
  }
  // In scope only if a DEDICATED unit test exists: a <name>.test.ts that
  // actually imports <name>.ts (import-verified → no basename collisions) and
  // is a unit test (not DB/integration). This excludes huge integration-tested
  // handlers (workspace.ts) even though some unit test imports them transitively.
  const base = path.posix.basename(f).replace(/\.tsx?$/, "");
  const cov = coverage().get(f) || [];
  return cov.some((t) => !t.integ && path.posix.basename(t.test).replace(/\.test\.tsx?$/, "") === base);
}

function autoDiscover() {
  return SCAN_ROOTS.flatMap(walkTs)
    .filter((f) => inScope(f))
    .sort();
}

// The unit test to run for a source: prefer one whose basename matches, else
// the first unit test that imports it.
function findTestFor(srcFile) {
  const cov = coverage().get(posix(srcFile)) || [];
  const base = path.posix.basename(srcFile).replace(/\.tsx?$/, "");
  const dedicated = cov.find((t) => !t.integ && path.posix.basename(t.test).replace(/\.test\.tsx?$/, "") === base);
  if (dedicated) return dedicated.test;
  const anyUnit = cov.find((t) => !t.integ);
  return anyUnit ? anyUnit.test : null;
}

function targetFiles(argv) {
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const explicit = argv.filter((a) => !a.startsWith("--"));
  if (explicit.length) return explicit;

  if (flags.has("--diff") || flags.has("--staged")) {
    let changed = "";
    try {
      if (flags.has("--staged")) changed = sh("git diff --name-only --cached");
      else {
        const base = sh("git merge-base HEAD main").trim();
        changed = sh(`git diff --name-only ${base}`) + "\n" + sh("git diff --name-only");
      }
    } catch {
      /* ignore */
    }
    return [...new Set(changed.split(/\r?\n/))]
      .map((f) => f.trim())
      .filter((f) => f && /^src\/.+\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !/\.d\.ts$/.test(f) && !f.includes("__tests__") && existsSync(f));
  }
  return autoDiscover(); // AUTO / --all
}

// ── mutation operators ──────────────────────────────────────────────────────
const BINARY = {
  ">": ">=", "<": "<=", ">=": ">", "<=": "<",
  "==": "!=", "!=": "==", "===": "!==", "!==": "===",
  "&&": "||", "||": "&&", "??": "||",
  "+": "-", "-": "+", "*": "/", "/": "*", "%": "*",
};

// Walk the AST and collect mutation points: {start, end, replacement, mutator, line}
function findMutants(srcFile, code) {
  const sf = ts.createSourceFile(srcFile, code, ts.ScriptTarget.Latest, true, /\.tsx$/.test(srcFile) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const mutants = [];
  const add = (start, end, replacement, mutator, original) => {
    const { line } = sf.getLineAndCharacterOfPosition(start);
    mutants.push({ start, end, replacement, mutator, original, line: line + 1 });
  };

  const visit = (node) => {
    // binary operators
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.getText(sf);
      if (BINARY[op]) {
        add(node.operatorToken.getStart(sf), node.operatorToken.getEnd(), BINARY[op], "Binary", op);
      }
    }
    // boolean literals
    if (node.kind === ts.SyntaxKind.TrueKeyword) add(node.getStart(sf), node.getEnd(), "false", "Boolean", "true");
    if (node.kind === ts.SyntaxKind.FalseKeyword) add(node.getStart(sf), node.getEnd(), "true", "Boolean", "false");
    // logical-not removal:  !x -> x
    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) {
      const s = node.getStart(sf);
      add(s, s + 1, "", "RemoveNot", "!");
    }
    // string literals (skip import/export specifiers)
    if (ts.isStringLiteral(node)) {
      const pk = node.parent?.kind;
      const isModulePath =
        pk === ts.SyntaxKind.ImportDeclaration ||
        pk === ts.SyntaxKind.ExportDeclaration ||
        pk === ts.SyntaxKind.ImportSpecifier ||
        pk === ts.SyntaxKind.ExternalModuleReference;
      if (!isModulePath && node.text.length > 0) {
        add(node.getStart(sf), node.getEnd(), '""', "String", JSON.stringify(node.text).slice(0, 24));
      }
    }
    // numeric literal +1 / 0 swap (cheap arithmetic check)
    if (ts.isNumericLiteral(node)) {
      const v = node.text;
      const repl = v === "0" ? "1" : "0";
      add(node.getStart(sf), node.getEnd(), repl, "Number", v);
    }
    // regex literals: drop ^ / $ anchors (the highest-value regex mutations)
    if (node.kind === ts.SyntaxKind.RegularExpressionLiteral) {
      const text = node.getText(sf); // /pattern/flags
      const lastSlash = text.lastIndexOf("/");
      const pattern = text.slice(1, lastSlash);
      const flags = text.slice(lastSlash + 1);
      const start = node.getStart(sf);
      const end = node.getEnd();
      if (pattern.includes("^")) {
        add(start, end, "/" + pattern.replace("^", "") + "/" + flags, "RegexAnchor", "^");
      }
      if (pattern.includes("$")) {
        const i = pattern.lastIndexOf("$");
        add(start, end, "/" + pattern.slice(0, i) + pattern.slice(i + 1) + "/" + flags, "RegexAnchor", "$");
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return mutants;
}

// ── test runner (only this file's own test) ─────────────────────────────────
function runTest(testFile) {
  const r = spawnSync(VITEST_BIN, ["run", testFile, "--no-coverage", "--silent"], {
    stdio: "ignore",
    shell: process.platform === "win32",
  });
  return r.status === 0; // true = tests PASSED
}

// ── per-file mutate loop ────────────────────────────────────────────────────
function whackFile(srcFile) {
  const testFile = findTestFor(srcFile);
  if (!testFile) {
    console.log(`  \x1b[33m⤬ ${srcFile} — no matching test, skipped\x1b[0m`);
    return null;
  }
  // Safety: never mutate a file with uncommitted changes — we couldn't tell our
  // mutation from the user's edits (or a prior stray), and restore would clobber.
  if (!gitClean(srcFile)) {
    console.log(`  \x1b[33m⤬ ${srcFile} — has uncommitted changes, skipped (commit/stash first)\x1b[0m`);
    return null;
  }
  const original = readFileSync(srcFile, "utf8");
  const mutants = findMutants(srcFile, original);
  if (!mutants.length) return { srcFile, testFile, killed: 0, total: 0, moles: [] };

  // baseline must be green or results are meaningless
  if (!runTest(testFile)) {
    console.log(`  \x1b[31m✗ ${srcFile} — baseline test ${testFile} is RED, skipped\x1b[0m`);
    return null;
  }

  const moles = [];
  let killed = 0;
  activeRestore = { file: srcFile, content: original }; // so a signal handler can restore
  try {
    for (let i = 0; i < mutants.length; i++) {
      const m = mutants[i];
      writeFileSync(srcFile, original.slice(0, m.start) + m.replacement + original.slice(m.end));
      const passed = runTest(testFile); // passed = mutant SURVIVED
      if (passed) moles.push(m);
      else killed++;
      process.stdout.write(`\r  ${path.posix.basename(srcFile)}: ${i + 1}/${mutants.length} (${moles.length} moles)   `);
    }
  } finally {
    writeFileSync(srcFile, original); // ALWAYS restore
    activeRestore = null;
  }
  process.stdout.write("\r" + " ".repeat(60) + "\r");
  return { srcFile, testFile, killed, total: mutants.length, moles };
}

// ── reporting ───────────────────────────────────────────────────────────────
function report(results) {
  let totalKilled = 0;
  let total = 0;
  let totalMoles = 0;
  for (const r of results.filter(Boolean)) {
    totalKilled += r.killed;
    total += r.total;
    totalMoles += r.moles.length;
    if (!r.moles.length) {
      if (r.total) console.log(`\x1b[32m✔ ${r.srcFile} — ${r.killed}/${r.total}, no moles\x1b[0m`);
      continue;
    }
    const src = readFileSync(r.srcFile, "utf8").split("\n");
    console.log(`\n\x1b[1m🐹 ${r.srcFile}\x1b[0m — ${r.moles.length} mole(s) (${r.killed}/${r.total} killed)`);
    const byLine = new Map();
    for (const m of r.moles) {
      if (!byLine.has(m.line)) byLine.set(m.line, []);
      byLine.get(m.line).push(m);
    }
    for (const ln of [...byLine.keys()].sort((a, b) => a - b)) {
      console.log(`  \x1b[36mL${ln}\x1b[0m  ${(src[ln - 1] || "").trim().slice(0, 70)}`);
      for (const m of byLine.get(ln)) console.log(`        ↳ ${m.mutator}: ${m.original} → ${m.replacement || "(removed)"}`);
    }
  }
  const score = total ? ((totalKilled / total) * 100).toFixed(1) : "n/a";
  console.log(`\n\x1b[1m── score: ${score}%  |  ${totalKilled}/${total} killed  |  ${totalMoles} moles left ──\x1b[0m`);
  if (!totalMoles) console.log("\x1b[32m✔ all moles whacked!\x1b[0m\n");
  else
    console.log(
      "Whack a mole: add a test that FAILS on the listed change, then re-run.\n" +
        "(Some are 'equivalent' — no input tells original from mutant. Leave those.)\n",
    );
  return totalMoles;
}

// ── main ────────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const isAuto = !argv.some((a) => !a.startsWith("--")) && !argv.includes("--diff") && !argv.includes("--staged");
const files = targetFiles(argv);

if (!files.length) {
  console.error("whack-a-mole: no target files. Try `npm run whack -- --list`.");
  process.exit(1);
}
if (!existsSync(VITEST_BIN)) {
  console.error(`whack-a-mole: vitest not found at ${VITEST_BIN}`);
  process.exit(1);
}
if (argv.includes("--list")) {
  console.log(`\nwhack-a-mole would mutate ${files.length} file(s):\n` + files.map((f) => "   • " + f).join("\n") + "\n");
  process.exit(0);
}
if (isAuto) console.log(`\n🔨 AUTO: ${files.length} file(s) with a matching test. Each mutant runs only that file's test.\n`);
else console.log(`\n🔨 whack-a-mole: ${files.length} file(s)\n`);

const results = files.map(whackFile);
const moles = report(results);
process.exit(moles > 0 ? 1 : 0);
