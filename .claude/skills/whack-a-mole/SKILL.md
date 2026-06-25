---
name: whack-a-mole
description: Lightweight mutation testing (no Stryker). Injects one small bug at a time into a target file and runs only that file's own test — surviving mutants are "moles" your tests don't catch. Use to harden a file's tests, check a diff before pushing, or raise a mutation score, without Stryker's heavy full-suite-per-mutant cost.
---

# whack-a-mole 🐹 — lightweight mutation testing

## What this is
Mutation testing injects fake bugs into your code and checks whether your tests
catch them. A **surviving mutant** = a broken-code variant your tests let pass =
a gap in the tests (the code itself is fine).

This is a **self-contained engine** (`scripts/whack-a-mole.mjs`) — **not** a
Stryker wrapper. Stryker is heavy: it copies the whole project to a sandbox and
re-runs the ENTIRE vitest suite per mutant (~17k mutants / ~95h here). whack-a-mole:

1. parses a file with the **TypeScript compiler** (already a dependency),
2. generates mutants in place, one operator change at a time,
3. runs **only that file's own `*.test.ts`** per mutant (not the whole suite),
4. always restores the file, then reports the survivors.

Tradeoff: fewer operators / simpler model than Stryker, but **no sandbox, no
heavy dependency, and far faster** (per-file test scope). On a regex-heavy file
it lands within a point or two of Stryker (e.g. markdown-detect: 95.5% vs 98.6%).

> The **all-files** safety net is the 80% **coverage** gate (`npm run test:coverage`).
> whack-a-mole is the **quality** check on specific logic. See
> `.claude/rules/TEST_BASELINE_FRAMEWORK.md`.

## How to run

```bash
# AUTO — every source file that has a matching test (self-maintaining).
# Discovered at runtime, so files added later are picked up automatically.
npm run whack            # (alias: npm run test:mutation)

npm run whack -- --list                                # show targets, don't run
npm run whack -- src/lib/utils/markdown-detect.ts      # a file (fastest, daily)
npm run whack -- --diff                                # changed vs main
npm run whack -- --staged                              # staged only
```

**AUTO is self-maintaining and classified by TEST, not by folder.** A file under
`src/lib`, `src/hooks`, or `src/app/api/mcp` is in scope when it has a
**dedicated unit test**: a `<name>.test.ts` that actually *imports* `<name>.ts`
(import-verified, so files that share a basename across folders aren't confused)
**and** is a unit test — i.e. it does NOT lean on the DB/Supabase (≥6 references
⇒ "integration", skipped). So a pure-logic MCP tool like `normalize-args.ts` is
included, while a DB-backed handler like `workspace.ts` (whose test hits Supabase
33×) is excluded — without naming either. Also excluded structurally:
`supabase/`, `stores/`, `constants/`, type-only / generated / `index.ts`. The
scope scales itself: a new file with a dedicated unit test joins automatically; a
new DB-backed handler with an integration test is auto-excluded — no list to keep.

Output lists each file's remaining **moles** grouped by line, with the exact
change, plus a score (`killed / total`). Exit code is non-zero if any mole is up.

## The mutation operators
| Operator | Example change |
|---|---|
| `Binary` | `>`↔`>=`, `<`↔`<=`, `===`↔`!==`, `&&`↔`||`, `+`↔`-`, `*`↔`/`, `??`→`||` |
| `Boolean` | `true`↔`false` |
| `RemoveNot` | `!x` → `x` |
| `String` | `"text"` → `""` |
| `Number` | `0`↔`1` |
| `RegexAnchor` | drop `^` / `$` from a regex literal |

## The whack loop
For each mole, **add a test that fails on the listed change**, then re-run until
the file is clean (or only equivalent moles remain).

1. **Read the mole** — operator + change tell you exactly what broke. E.g.
   `RegexAnchor: ^ → …` means the `^` start-anchor was dropped, so the pattern
   now matches mid-line too.
2. **Find an input that flips** — a value where the ORIGINAL gives one result and
   the MUTANT another. For a dropped `^`: an input where the marker appears
   mid-line should be `false` (matches only at line start). Assert that.
3. **Prefer exact assertions** — `toBe` / `toEqual` on real values kill far more
   mutants than `toBeDefined` / `toContain`. 100% line coverage with loose asserts
   is exactly what this exposes.
4. **Re-run** `npm run whack -- <file>` and confirm the mole is gone.

## Equivalent mutants — don't chase these
Some moles **cannot** be killed: no input distinguishes the original from the
mutant (e.g. `(^|[^x])` where dropping `^` changes nothing because the other
branch already matches, or an early `return ""` for empty input the rest of the
function would also produce). Recognise them and stop — a realistic target for
well-tested pure logic is **85–100%**; the last few points are usually
equivalents.

## Safety
The engine mutates files in place, so it guards against leaving a file broken:
- it **skips any file with uncommitted changes** (commit/stash first) — so it
  never clobbers your edits and a prior stray mutation can't be mistaken for clean,
- it **restores the in-flight file on Ctrl-C / kill / crash** (SIGINT/SIGTERM/
  uncaughtException), not just on normal completion.

## Files
- `scripts/whack-a-mole.mjs` — the engine (TS-compiler mutate + per-file vitest)
- no config file, no extra dependency — it uses `typescript` + `vitest`, both
  already installed
