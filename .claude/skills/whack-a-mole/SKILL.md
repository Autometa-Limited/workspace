---
name: whack-a-mole
description: Fast, targeted mutation testing. Mutates only the file(s) you point at (or the files changed on your branch), lists the surviving mutants as "moles", and walks you through whacking each one with a test. Use when you want to harden a file's tests, check a diff before pushing, or raise a mutation score — WITHOUT the ~95h full-repo run.
---

# whack-a-mole 🐹 — fast mutation testing

## What this is
Mutation testing (Stryker) injects fake bugs into your code and checks whether
your tests catch them. A **surviving mutant** = a broken-code variant your tests
let pass = a gap in the tests (the code itself is fine).

Running it on the whole repo is ~17k mutants / **~95 hours** here (every mutant
re-runs the full vitest suite, `fileParallelism` is off). This skill keeps it
**fast** by never mutating the whole repo — only the file(s) you target, or your
branch's changed files. A single file is seconds-to-minutes.

> The **all-files** safety net is the 80% **coverage** gate (`npm run test:coverage`).
> Mutation is the **quality** check on specific high-value logic. See
> `.claude/rules/TEST_BASELINE_FRAMEWORK.md`.

## When to use
- "Harden the tests for `<file>`" / "raise its mutation score"
- "Check my diff is well-tested before I push"
- After writing new pure-logic code (parsers, validators, helpers, permissions)

Not for: whole-repo audits (too slow), UI components (tested via Playwright, not
unit tests — mutation just produces noise there).

## How to run

```bash
# AUTO — every source file that has a matching test (self-maintaining).
# Discovers the file set at runtime, so files added later are picked up
# automatically — there is no list to maintain. SLOW (full sweep); for CI /
# periodic hardening, not daily use.
npm run whack

# see what AUTO would mutate, without running (fast)
npm run whack -- --list

# a specific file (fastest — daily use)
npm run whack -- src/lib/utils/markdown-detect.ts

# everything you changed on this branch vs main
npm run whack -- --diff

# only what's staged
npm run whack -- --staged
```

**AUTO mode is self-maintaining.** A source file under `src/{lib,hooks,app/api/mcp}`
is in scope when a `*.test.ts` with the same basename exists (anywhere in `src/`
or `tests/`). Type-only, generated, `index.ts`, and `supabase/` wrappers are
skipped (no logic to mutate). Add a new file **with a test** and it joins the
sweep automatically — nothing to edit.

Output lists each file's remaining **moles** grouped by line, e.g.:

```
🐹 src/lib/utils/markdown-detect.ts — 3 mole(s) still up
  L18  /^#{1,6}\s/m.test(text) || // headings
        ↳ [survived] Regex: /#{1,6}\s/m
── score: 88.2%  |  60/68 killed  |  3 moles left ──
```

## The whack loop
For each mole, **add a test that fails on the listed replacement**, then re-run
until the file is clean (or only equivalent moles remain).

1. **Read the mole.** `mutatorName` + `replacement` tell you exactly what was
   broken. Example: `Regex: /#{1,6}\s/m` means the `^` anchor was dropped — the
   regex now matches `#` anywhere, not just at line start.
2. **Find an input that flips.** Pick a value where the ORIGINAL gives one result
   and the MUTANT gives another. For the `^` example: `"text # here"` → original
   `false` (no line-start `#`), mutant `true`. So
   `expect(looksLikeMarkdown("text # here")).toBe(false)` kills it.
3. **Prefer exact assertions.** `toBe` / `toEqual` on real values kill far more
   mutants than `toBeDefined` / `toContain` / `toBeGreaterThan`. A test with 100%
   line coverage but loose assertions is exactly what mutation testing exposes.
4. **Re-run** `npm run whack -- <file>` and confirm the mole is gone.

### Common mutators → how to whack
| Mutator | What broke | Kill it with |
|---|---|---|
| `ConditionalExpression` (→true/false) | a branch is forced on/off | a case that exercises BOTH sides of the `if` |
| `EqualityOperator` (`>`↔`>=`) | a boundary | an input exactly AT the boundary |
| `Regex` (anchor/quantifier change) | `^ $ \s+ \d+` loosened | input that matches original but not the mutant (or vice-versa) |
| `StringLiteral` (→ `""` / "Stryker was here!") | output text not asserted | assert the exact string with `toBe` |
| `ArrayDeclaration`/`ObjectLiteral` (→ `[]`/`{}`) | a returned shape | assert the array length / object fields exactly |
| `BlockStatement` (→ `{}`) | a side effect deleted | assert the side effect happened |
| `ArithmeticOperator` (`+`↔`-`) | a calculation | assert the exact computed value |

## Equivalent mutants — don't chase these
Some moles **cannot** be killed: no input distinguishes the original from the
mutant (e.g. a defensive guard whose else-branch is unreachable, or an early
`return ""` for empty input that the rest of the function would also produce).
Recognise them, and either leave them or annotate:

```ts
// Stryker disable next-line all -- defensive: <why it's unreachable>
```

A realistic target for well-tested pure logic is **80–95%**; 100% usually means
you're fighting equivalents. Stop when the only moles left are equivalent.

## Promote a file to the standing gate
Once a file scores well, add it to `stryker.conf.json` → `mutate` so the gate
(`npm run test:mutation`) keeps it honest going forward.

## Files
- `scripts/whack-a-mole.mjs` — the runner (parses `reports/mutation/mutation.json`)
- `stryker.conf.json` — Stryker config (testRunner: vitest, break: 50)
- `reports/mutation/mutation.html` — full visual report after any run
