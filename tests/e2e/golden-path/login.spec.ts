import { test, expect } from "@playwright/test";

// Login — the standalone workspace is Google-only, self-serve sign-in (no
// email/password). Local/e2e runs in no-login mode (the middleware auth gate
// is skipped outside production), so /login renders for everyone and we can
// assert the screen + that the button kicks off the Google OAuth redirect.
// The real Google consent screen can't be driven by a bot, so we intercept
// the Supabase /authorize hop and abort rather than completing it.

test.describe("login — Google-only sign-in", () => {
  test("renders the workspace sign-in with a single Google button", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(
      page.getByRole("heading", { name: /^workspace$/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /continue with google/i }),
    ).toBeVisible();
    // Self-serve copy — signing in provisions the workspace automatically.
    await expect(page.getByText(/signing in sets up your workspace/i)).toBeVisible();
  });

  test("'Continue with Google' starts the Google OAuth redirect", async ({
    page,
  }) => {
    await page.goto("/login");

    // supabase-js signInWithOAuth navigates to
    // <SUPABASE_URL>/auth/v1/authorize?provider=google&... — intercept that
    // hop and abort so the test never leaves for real Google.
    let authorizeUrl: string | null = null;
    await page.route(/\/auth\/v1\/authorize.*/i, async (route) => {
      authorizeUrl = route.request().url();
      await route.abort();
    });

    await page.getByRole("button", { name: /continue with google/i }).click();

    await expect.poll(() => authorizeUrl, { timeout: 10_000 }).not.toBeNull();
    expect(authorizeUrl).toMatch(/provider=google/);
    // The redirect carries the workspace as the post-login destination.
    expect(decodeURIComponent(authorizeUrl!)).toContain("/auth/callback");
  });
});
