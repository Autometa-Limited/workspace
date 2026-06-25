import { describe, it, expect, vi } from "vitest";
import crypto from "crypto";

// mintAccessToken inserts a row into api_keys via the admin client — stub it.
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(async () => ({
    from: () => ({ insert: async () => ({ error: null }) }),
  })),
}));

import { POST } from "../route";
import {
  makeClientId,
  makeAuthCode,
  makeRefreshToken,
} from "@/lib/mcp-oauth/tokens";

const redirect = "https://claude.ai/api/mcp/auth_callback";
const clientId = makeClientId({ redirect_uris: [redirect] });

// Form-encoded request stub (OAuth token endpoint default content type).
const formReq = (params: Record<string, string>) =>
  ({
    headers: {
      get: (k: string) =>
        k.toLowerCase() === "content-type"
          ? "application/x-www-form-urlencoded"
          : null,
    },
    text: async () => new URLSearchParams(params).toString(),
  }) as never;

const pkce = (verifier: string) =>
  crypto.createHash("sha256").update(verifier).digest("base64url");

describe("oauth token endpoint", () => {
  it("exchanges a valid PKCE auth code for an amk_ access token + refresh token", async () => {
    const verifier = "verifier-abc-1234567890-XYZ";
    const code = makeAuthCode({
      personal: false,
      person_id: "p1",
      org_id: "o1",
      client_id: clientId,
      redirect_uri: redirect,
      code_challenge: pkce(verifier),
    });
    const res = await POST(
      formReq({
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
        redirect_uri: redirect,
        client_id: clientId,
      }),
    );
    const json = await res.json();
    expect(json.access_token).toMatch(/^amk_/);
    expect(json.token_type).toBe("Bearer");
    expect(json.refresh_token).toMatch(/^mcpr_/);
    expect(json.scope).toBe("mcp");
  });

  it("rejects a wrong PKCE verifier", async () => {
    const code = makeAuthCode({
      personal: false,
      person_id: "p1",
      org_id: "o1",
      client_id: clientId,
      redirect_uri: redirect,
      code_challenge: pkce("the-real-verifier"),
    });
    const res = await POST(
      formReq({
        grant_type: "authorization_code",
        code,
        code_verifier: "WRONG-VERIFIER",
        redirect_uri: redirect,
        client_id: clientId,
      }),
    );
    expect((await res.json()).error).toBe("invalid_grant");
  });

  it("rejects a redirect_uri mismatch", async () => {
    const verifier = "v-mismatch-123456";
    const code = makeAuthCode({
      personal: false,
      person_id: "p1",
      org_id: "o1",
      client_id: clientId,
      redirect_uri: redirect,
      code_challenge: pkce(verifier),
    });
    const res = await POST(
      formReq({
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
        redirect_uri: "https://claude.ai/other",
        client_id: clientId,
      }),
    );
    expect((await res.json()).error).toBe("invalid_grant");
  });

  it("exchanges a refresh token for a fresh access token", async () => {
    const refresh = makeRefreshToken({
      personal: false,
      person_id: "p1",
      org_id: "o1",
      client_id: clientId,
    });
    const res = await POST(
      formReq({
        grant_type: "refresh_token",
        refresh_token: refresh,
        client_id: clientId,
      }),
    );
    expect((await res.json()).access_token).toMatch(/^amk_/);
  });

  it("rejects an unsupported grant_type", async () => {
    const res = await POST(formReq({ grant_type: "password" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("unsupported_grant_type");
  });
});
