import { defineConfig, devices } from "@playwright/test";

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
