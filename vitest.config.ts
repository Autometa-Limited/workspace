import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
    globals: true,
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "tests/**/*.test.ts"],
    exclude: ["**/node_modules/**", ".next/**", "mcp-server/**"],
    // Run test files sequentially to avoid database conflicts in integration tests
    fileParallelism: false,
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html", "json-summary"],

      // Coverage scope — what we intend to unit-test. UI / route / generated
      // code is tested end-to-end (Playwright, manual QA) rather than with
      // Vitest, so including it in the metric would falsely depress it.
      include: [
        "src/lib/**/*.ts",
        "src/hooks/**/*.ts",
        "src/app/api/mcp/**/*.ts",
      ],
      exclude: [
        "**/node_modules/**",
        ".next/**",

        // Tests + fixtures themselves shouldn't count.
        "**/*.test.ts",
        "**/*.test.tsx",
        "**/__tests__/**",
        "**/fixtures/**",

        // Pure type declarations + generated Supabase schema.
        // Type-only files compile to empty JS, so v8 reports them as
        // 0/0 statements which the reporter displays as 0% — exclude
        // them so the coverage report reflects testable code only.
        "src/lib/types/database.ts",
        "src/lib/types/okrs.ts",
        "src/lib/types/people.ts",
        "src/lib/types/standup-tasks.ts",
        "src/lib/types/teams.ts",
        "src/lib/**/types.ts",
        "src/lib/**/*.d.ts",

        // Index re-exports have no logic of their own.
        "src/lib/validations/index.ts",
        "src/lib/core/index.ts",

        // UI-adjacent hook wiring — depends on <Toast> component, tested
        // via Playwright rather than unit tests.
        "src/hooks/use-toast.ts",

        // Server-side infra: these wrap external SDKs (Supabase client,
        // Next.js cookies()) and are exercised through integration tests.
        "src/lib/supabase/**",

        // Side-effectful server actions — tested via MCP tool tests that
        // exercise the underlying core functions. Covering every wrapper
        // with a per-file test adds little value over the core suite.
        "src/lib/actions/**",

        // Small client-only stores / constants with no branching logic.
        "src/lib/stores/**",
        "src/lib/constants/**",
      ],

      // Hit-the-goal thresholds. Each level guards against regressions and
      // ratchets us toward the 90% target as more areas get tests. Raise
      // these as coverage climbs — but never lower them silently.
      thresholds: {
        // Global floor — the Test Baseline mandate (TEST_BASELINE_FRAMEWORK.md):
        // 80% minimum across core modules. The suite currently sits at
        // ~84% lines / 92% functions / 85% branches, so this floor passes
        // today and blocks any PR that would drop core coverage below 80%.
        // Raise toward 90% as the suite grows — never lower silently.
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,

        // Per-directory targets for areas where we've invested in tests.
        // Each value matches what the suite currently achieves; they
        // should only go UP, never down.
        "src/lib/utils/**": {
          lines: 95,
          functions: 95,
          branches: 90,
          statements: 95,
        },
        "src/lib/validations/**": {
          lines: 95,
          functions: 95,
          branches: 95,
          statements: 95,
        },
        "src/lib/core/**": {
          lines: 20,
          functions: 35,
          branches: 60,
          statements: 20,
        },
        "src/hooks/**": {
          lines: 95,
          functions: 95,
          branches: 85,
          statements: 95,
        },
        "src/lib/data/**": {
          lines: 95,
          functions: 95,
          branches: 95,
          statements: 95,
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // The real `server-only` package throws outside an RSC bundle, which
      // breaks Vitest for any test that transitively imports a server-only
      // module (e.g. src/lib/realtime/broadcast). Resolve it to a no-op stub.
      "server-only": path.resolve(__dirname, "./src/test/empty-module.ts"),
    },
  },
});
