import { defineConfig, devices } from "@playwright/test";
import dotenv from "dotenv";

// Load .env.local into the test-runner process so helpers can use the Supabase
// service role for deterministic page setup (the dev server gets these via Next,
// but the Playwright process otherwise wouldn't).
dotenv.config({ path: ".env.local" });

// E2E config for the standalone workspace. No auth/login — the app runs in the
// no-login test mode (fixed staging identity), so specs hit /workspace directly.
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  timeout: 60_000,
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
    // Seed the first-run tour as already-seen so its full-screen welcome
    // overlay doesn't intercept clicks in clean browser contexts. Specs that
    // test the tour itself clear this key via addInitScript before navigating.
    storageState: "tests/e2e/.storage/tour-seen.json",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "npm run dev -- -p 3000",
    url: "http://localhost:3000/workspace",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
