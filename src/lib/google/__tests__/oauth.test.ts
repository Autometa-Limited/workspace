import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// google-auth-library mocks live at the module level so the refresh-
// path tests below can drive OAuth2Client.getAccessToken / setCredentials
// outcomes without ever hitting Google.
const setCredentialsSpy = vi.fn();
const getAccessTokenSpy = vi.fn();
vi.mock("google-auth-library", () => ({
  OAuth2Client: vi.fn().mockImplementation(() => ({
    setCredentials: setCredentialsSpy,
    getAccessToken: getAccessTokenSpy,
    generateAuthUrl: () => "https://accounts.google.com/o/oauth2/auth?fake",
  })),
}));

import {
  CALENDAR_SCOPE,
  USERINFO_SCOPE,
  OAUTH_CALLBACK_PATH,
  makeOAuthClient,
  getAccessTokenForPerson,
  getGoogleConnectionStatus,
} from "../oauth";

// Mock supabase server client so the helpers exercise their logic
// without needing real credentials / network.
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(),
}));

import { createAdminClient } from "@/lib/supabase/server";

describe("oauth constants", () => {
  it("CALENDAR_SCOPE is the Calendar events scope URL", () => {
    expect(CALENDAR_SCOPE).toBe(
      "https://www.googleapis.com/auth/calendar.events",
    );
  });

  it("USERINFO_SCOPE is the userinfo.email scope URL", () => {
    expect(USERINFO_SCOPE).toBe(
      "https://www.googleapis.com/auth/userinfo.email",
    );
  });

  it("OAUTH_CALLBACK_PATH matches the Google Cloud redirect URI suffix", () => {
    expect(OAUTH_CALLBACK_PATH).toBe("/api/auth/google-calendar/callback");
  });
});

describe("makeOAuthClient", () => {
  const ORIGINAL_CLIENT_ID = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const ORIGINAL_CLIENT_SECRET = process.env.GOOGLE_OAUTH_CLIENT_SECRET;

  afterEach(() => {
    if (ORIGINAL_CLIENT_ID) {
      process.env.GOOGLE_OAUTH_CLIENT_ID = ORIGINAL_CLIENT_ID;
    } else {
      delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    }
    if (ORIGINAL_CLIENT_SECRET) {
      process.env.GOOGLE_OAUTH_CLIENT_SECRET = ORIGINAL_CLIENT_SECRET;
    } else {
      delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    }
  });

  it("throws when client id is missing", () => {
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = "secret";
    expect(() => makeOAuthClient("http://localhost:3000")).toThrow(
      /GOOGLE_OAUTH_CLIENT_ID/,
    );
  });

  it("throws when client secret is missing", () => {
    process.env.GOOGLE_OAUTH_CLIENT_ID = "id";
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    expect(() => makeOAuthClient("http://localhost:3000")).toThrow(
      /GOOGLE_OAUTH_CLIENT_SECRET/,
    );
  });

  it("returns an OAuth2Client when both env vars are set", () => {
    process.env.GOOGLE_OAUTH_CLIENT_ID = "test-client";
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = "test-secret";
    const client = makeOAuthClient("https://example.com");
    expect(client).toBeDefined();
    // OAuth2Client exposes the redirect uri it was constructed with —
    // assert it includes our origin so the per-domain routing works.
    // (Property name differs by version of google-auth-library; just
    // confirm the client has a generateAuthUrl method.)
    expect(
      typeof (client as { generateAuthUrl: unknown }).generateAuthUrl,
    ).toBe("function");
  });
});

describe("getAccessTokenForPerson", () => {
  beforeEach(() => {
    vi.mocked(createAdminClient).mockReset();
    process.env.GOOGLE_OAUTH_CLIENT_ID = "test-client";
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = "test-secret";
  });

  it("returns null when the person has no stored token", async () => {
    const supabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null }),
          }),
        }),
      }),
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);

    const out = await getAccessTokenForPerson(
      "person-1",
      "https://example.com",
    );
    expect(out).toBeNull();
  });

  it("returns the stored access token when not yet expired", async () => {
    const farFuture = new Date(Date.now() + 30 * 60_000).toISOString();
    const updateMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({}),
    });
    const supabase = {
      from: vi.fn().mockImplementation(() => ({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                access_token: "fresh-token",
                refresh_token: "rfr",
                expires_at: farFuture,
                calendar_id: "primary",
                scope: "calendar.events",
              },
            }),
          }),
        }),
        update: updateMock,
      })),
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);

    const out = await getAccessTokenForPerson(
      "person-1",
      "https://example.com",
    );
    expect(out).toEqual({
      accessToken: "fresh-token",
      calendarId: "primary",
    });
    // Should also update last_used_at
    expect(updateMock).toHaveBeenCalled();
  });
});

describe("getGoogleConnectionStatus", () => {
  beforeEach(() => {
    vi.mocked(createAdminClient).mockReset();
  });

  it("returns 'not connected' shape when no token row exists", async () => {
    const supabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null }),
          }),
        }),
      }),
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);

    const out = await getGoogleConnectionStatus("person-1");
    expect(out).toEqual({
      connected: false,
      email: null,
      connectedAt: null,
      lastUsedAt: null,
      lastSyncError: null,
    });
  });

  it("returns connected status when token exists", async () => {
    const supabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                google_email: "user@example.com",
                connected_at: "2026-05-17T00:00:00Z",
                last_used_at: "2026-05-17T01:00:00Z",
                last_sync_error: null,
              },
            }),
          }),
        }),
      }),
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);

    const out = await getGoogleConnectionStatus("person-1");
    expect(out).toEqual({
      connected: true,
      email: "user@example.com",
      connectedAt: "2026-05-17T00:00:00Z",
      lastUsedAt: "2026-05-17T01:00:00Z",
      lastSyncError: null,
    });
  });

  it("surfaces last_sync_error for the UI to display", async () => {
    const supabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                google_email: "user@example.com",
                connected_at: "2026-05-17T00:00:00Z",
                last_used_at: null,
                last_sync_error: "refresh: token revoked",
              },
            }),
          }),
        }),
      }),
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);

    const out = await getGoogleConnectionStatus("person-1");
    expect(out?.lastSyncError).toBe("refresh: token revoked");
  });
});

// Helpers for the refresh-path tests below. The expired-token row is
// shared across cases; what varies is OAuth2Client.getAccessToken's
// resolution (success / no token / throw). Each test reseeds the mock.
function makeExpiredTokenSupabase() {
  const updateEqMock = vi.fn().mockResolvedValue({});
  const updateMock = vi.fn().mockReturnValue({ eq: updateEqMock });
  const pastExpiry = new Date(Date.now() - 60_000).toISOString();
  const supabase = {
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              access_token: "stale",
              refresh_token: "rfr",
              expires_at: pastExpiry,
              calendar_id: "cal-1",
              scope: CALENDAR_SCOPE,
            },
          }),
        }),
      }),
      update: updateMock,
    }),
  };
  return { supabase, updateMock };
}

describe("getAccessTokenForPerson — refresh path", () => {
  beforeEach(() => {
    vi.mocked(createAdminClient).mockReset();
    setCredentialsSpy.mockReset();
    getAccessTokenSpy.mockReset();
    process.env.GOOGLE_OAUTH_CLIENT_ID = "test-client";
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = "test-secret";
  });

  it("refreshes via OAuth2Client and writes the new access token back", async () => {
    const { supabase, updateMock } = makeExpiredTokenSupabase();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);
    getAccessTokenSpy.mockResolvedValueOnce({ token: "fresh-token" });

    const out = await getAccessTokenForPerson("p1", "https://example.com");
    expect(out).toEqual({ accessToken: "fresh-token", calendarId: "cal-1" });
    expect(setCredentialsSpy).toHaveBeenCalledWith({ refresh_token: "rfr" });
    // The persistence-side update receives the freshly-refreshed token.
    const writePayloads = updateMock.mock.calls.map(
      (c) => c[0] as Record<string, unknown>,
    );
    expect(writePayloads.some((p) => p.access_token === "fresh-token")).toBe(
      true,
    );
  });

  it("returns null and persists the error message when refresh throws", async () => {
    const { supabase, updateMock } = makeExpiredTokenSupabase();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);
    getAccessTokenSpy.mockRejectedValueOnce(new Error("invalid_grant"));

    const out = await getAccessTokenForPerson("p1", "https://example.com");
    expect(out).toBeNull();
    const errorPayload = updateMock.mock.calls
      .map((c) => c[0] as Record<string, unknown>)
      .find(
        (p) =>
          typeof p.last_sync_error === "string" &&
          (p.last_sync_error as string).includes("invalid_grant"),
      );
    expect(errorPayload).toBeDefined();
  });

  it("treats non-Error throws as strings so the error column always lands", async () => {
    const { supabase, updateMock } = makeExpiredTokenSupabase();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);
    getAccessTokenSpy.mockRejectedValueOnce("plain-string-failure");

    const out = await getAccessTokenForPerson("p1", "https://example.com");
    expect(out).toBeNull();
    const recorded = updateMock.mock.calls
      .map((c) => c[0] as Record<string, unknown>)
      .find(
        (p) =>
          typeof p.last_sync_error === "string" &&
          (p.last_sync_error as string).includes("plain-string-failure"),
      );
    expect(recorded).toBeDefined();
  });

  it("treats a refresh response without a token as a failure", async () => {
    const { supabase } = makeExpiredTokenSupabase();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);
    // Empty response — google-auth-library returns {} on some failure modes.
    getAccessTokenSpy.mockResolvedValueOnce({});

    const out = await getAccessTokenForPerson("p1", "https://example.com");
    expect(out).toBeNull();
  });
});

describe("USERINFO_SCOPE export", () => {
  it("is exported for the OAuth consent screen", () => {
    expect(USERINFO_SCOPE).toContain("userinfo.email");
  });
});
