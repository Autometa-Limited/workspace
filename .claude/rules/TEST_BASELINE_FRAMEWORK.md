# `TEST_BASELINE_FRAMEWORK.md` — Automated Test Baseline & Coverage Gate

> **Stack:** Next.js + TypeScript + Vitest (`@vitest/coverage-v8`) + Stryker (mutation) + Playwright (E2E).
> All commands below are real `npm` scripts in this repo's `package.json`.

## 1. Objective & Thresholds
This framework establishes the official "Test Baseline" mandated for our codebase. No deployment to production or the workspace environment is permitted unless all safety nets pass.

### Core Metrics to Lock:
* **Unit Test Coverage:** Minimum **80% coverage** across all core logic and routing modules (`src/lib/**`, `src/hooks/**`, `src/app/api/mcp/**`). Enforced in `vitest.config.ts`.
* **E2E Golden Paths:** 100% success on core workflows automated via Playwright.
* **Zero False-Positives:** Every test must catch broken logic. Verified with Stryker mutation testing — a *surviving* mutant means a test that passes even when the code is broken.

> Coverage scope deliberately **excludes** UI components, pages, generated Supabase types, Supabase client wrappers, and side-effectful server actions — those are exercised via Playwright / integration tests, so counting them would falsely depress the metric. See the `exclude` list in `vitest.config.ts`.

---

## 2. The Integrated Framework Architecture
```
[Developer code push / local test run]
                     │
                     ▼
       ┌────────────────────────────┐
       │ Step 1: Base Test Execution│ ── (Fail) ──► [Block Deployment]
       │   npm run test:run         │
       └────────────────────────────┘
                     │
                     ▼
       ┌────────────────────────────┐
       │ Step 2: Coverage Analytics │ ── (< 80%) ──► [Reject Baseline Gate]
       │   npm run test:coverage    │
       └────────────────────────────┘
                     │
                     ▼
       ┌────────────────────────────┐
       │ Step 3: E2E Golden Paths   │ ── (Fail) ──► [Block Deployment]
       │   npm run test:e2e         │
       └────────────────────────────┘
                     │
                     ▼
       ┌────────────────────────────┐
       │ Step 4: Mutation Check     │ ── (survivor ─► [High-Alert: False Positive]
       │   npm run test:mutation    │     > break)
       └────────────────────────────┘
                     │
                     ▼
       [Baseline Locked & Verified Successfully]
```

Steps 1–3 are the **deploy gate** (`npm run verify:baseline` runs Step 2 + Step 3; Step 2 already runs the full suite). Step 4 (mutation) is heavier — run it in CI / periodically, not on every push.

---

## 3. Step-by-Step Implementation Guide

### Step 1 — Base Test Execution (already wired)
The whole suite must be green.
```bash
npm run test:run          # all vitest unit + integration tests
npm run test:unit         # core unit tests only
npm run test:integration  # core integration tests only
```
Any failure → **block deployment**. No exceptions, no `.skip` without a tracked removal date.

### Step 2 — Coverage Analytics (80% gate, enforced)
The coverage engine (`@vitest/coverage-v8`) and the 80% floor are configured in `vitest.config.ts` under `test.coverage.thresholds`:
```ts
thresholds: {
  lines: 80,
  functions: 80,
  branches: 80,
  statements: 80,
  // …plus per-directory targets that are higher where we've invested
  // (e.g. src/lib/utils/**, src/lib/validations/** at 95). These only go UP.
}
```
Run it:
```bash
npm run test:coverage     # vitest run --coverage; fails the build if any floor is breached
```
HTML report: `coverage/index.html`. **Raise the floor toward 90% as the suite grows — never lower it silently.**

### Step 3 — E2E Golden Paths (Playwright)
Core user workflows must pass end-to-end.
```bash
npm run test:e2e          # playwright test
npm run test:e2e:ui       # interactive runner
npm run test:e2e:report   # open last HTML report
```
A failing golden path → **block deployment**.

### Step 4 — Mutation Check (Zero False-Positives, Stryker)
Stryker rewrites the code with small mutations (`>` → `<`, `true` → `false`, deletes statements, …) and re-runs the tests. If a mutation **survives** (tests still pass), the test is a false positive — it doesn't actually verify the logic.
```bash
npm run test:mutation     # stryker run
```
- Config: `stryker.conf.json` (testRunner `vitest`, `coverageAnalysis: perTest`).
- `mutate` is scoped to **well-tested core modules** — expand the list as more areas earn real tests; mutating poorly-tested files only produces noise.
- Thresholds: `high: 80`, `low: 60`, `break: 50`. Score below `break` **fails the run**.
- HTML report: `reports/mutation/mutation.html`. Both `reports/mutation` and `.stryker-tmp` are gitignored.
- Incremental mode is on (`.stryker-tmp/incremental.json`) so re-runs only re-check changed code.

---

## 4. The Deploy Gate (one command)
Before any deploy:
```bash
npm run verify:baseline   # = test:coverage && test:e2e
```
This runs the full suite **with** the 80% coverage gate (Step 1 + Step 2) and the Playwright golden paths (Step 3). If it exits non-zero, **do not deploy**. Run `npm run test:mutation` separately (CI / periodic) to keep the false-positive gate honest.

---

## 5. Adding New Code
When you add logic to a covered module:
1. Write the test alongside it (`*.test.ts` next to the file or under `__tests__/`).
2. `npm run test:coverage` — stay at/above 80% (the per-dir floor if higher).
3. For critical logic, `npm run test:mutation` and confirm your new tests **kill** the mutants — not just execute the lines.

## 6. Current Baseline (snapshot)
- Suite: **105 test files / 1111 tests** green.
- Coverage: **~84% lines / 92% functions / 85% branches** (above the 80% floor).
- Mutation: scoped core modules pass the `break: 50` threshold (e.g. `notion-import.ts` ≈ 69%); surviving mutants are tracked as follow-up test gaps.
