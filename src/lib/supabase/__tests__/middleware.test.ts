import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

// updateSession builds a real Supabase server client via createServerClient
// from "@supabase/ssr". We replace it with a stub whose auth.getUser() returns
// whatever identity the test sets up, so we can exercise the redirect rules
// without a network/auth server.
const { createServerClientMock, getUserMock } = vi.hoisted(() => ({
  createServerClientMock: vi.fn(),
  getUserMock: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: createServerClientMock,
}));

import { updateSession } from "../middleware";

// Make getUser() resolve to a null user (unauthenticated) or a real user.
function setUser(user: { id: string } | null) {
  getUserMock.mockResolvedValue({ data: { user } });
}

function makeRequest(path: string): NextRequest {
  return new NextRequest(new URL(path, "http://localhost:3000"));
}

beforeEach(() => {
  createServerClientMock.mockReset();
  getUserMock.mockReset();
  // Every createServerClient() call hands back a client whose auth.getUser
  // is our controllable stub.
  createServerClientMock.mockImplementation(() => ({
    auth: { getUser: getUserMock },
  }));
});

// The production auth gate is skipped outside production (local "no-login test
// mode"). vitest runs with NODE_ENV="test", so these gate assertions must force
// production for the duration of the block, then restore.
describe("updateSession — production auth gate", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("unauthenticated", () => {
    it.each(["/workspace", "/workspace/abc", "/"])(
      "redirects %s to /login (no session)",
      async (path) => {
        setUser(null);
        const res = await updateSession(makeRequest(path));
        // NextResponse.redirect uses a 307 by default.
        expect([307, 308]).toContain(res.status);
        const location = res.headers.get("location");
        expect(location).toBeTruthy();
        expect(new URL(location!).pathname).toBe("/login");
      },
    );

    it("lets /login through without redirecting to /login", async () => {
      setUser(null);
      const res = await updateSession(makeRequest("/login"));
      const location = res.headers.get("location");
      // Pass-through NextResponse.next() carries no redirect Location.
      if (location) {
        expect(new URL(location, "http://localhost:3000").pathname).not.toBe(
          "/login",
        );
      } else {
        expect(location).toBeNull();
      }
    });

    it("lets the OAuth callback /auth/callback through", async () => {
      setUser(null);
      const res = await updateSession(makeRequest("/auth/callback"));
      expect(res.headers.get("location")).toBeNull();
    });

    it("lets API routes /api/... through", async () => {
      setUser(null);
      const res = await updateSession(makeRequest("/api/anything"));
      expect(res.headers.get("location")).toBeNull();
    });

    it("lets /.well-known OAuth discovery through (so Claude's connector can register)", async () => {
      setUser(null);
      const res = await updateSession(
        makeRequest("/.well-known/oauth-authorization-server"),
      );
      // Must NOT 307 to /login — claude.ai fetches this unauthenticated.
      expect(res.headers.get("location")).toBeNull();
    });
  });

  describe("authenticated", () => {
    it("redirects a signed-in user off /login to /workspace", async () => {
      setUser({ id: "u1" });
      const res = await updateSession(makeRequest("/login"));
      expect([307, 308]).toContain(res.status);
      const location = res.headers.get("location");
      expect(location).toBeTruthy();
      expect(new URL(location!).pathname).toBe("/workspace");
    });

    it("lets a signed-in user reach /workspace", async () => {
      setUser({ id: "u1" });
      const res = await updateSession(makeRequest("/workspace"));
      expect(res.headers.get("location")).toBeNull();
    });
  });
});

// Outside production the auth gate is bypassed entirely so local testing works
// without a real Supabase session. An unauthenticated request to a protected
// path must pass through (no /login redirect).
describe("updateSession — local dev bypass", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "development");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(["/workspace", "/workspace/abc"])(
    "does NOT redirect unauthenticated %s to /login",
    async (path) => {
      setUser(null);
      const res = await updateSession(makeRequest(path));
      expect(res.headers.get("location")).toBeNull();
    },
  );
});
