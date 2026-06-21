import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const inserts: unknown[] = [];
let identityPerson: unknown = { auth_user_id: "auth-1" };
let orgCount = 2;
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(async () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({ data: identityPerson, error: null }),
          // head:count path for resolveIdentity's second query
          eq: () => Promise.resolve({ count: orgCount, error: null }),
        }),
      }),
      insert: (row: unknown) => {
        inserts.push({ table, row });
        return Promise.resolve({ error: null });
      },
    }),
  })),
}));

import {
  isAllowedRedirect,
  makeClientId,
  readClientId,
  makeAuthCode,
  readAuthCode,
  makeRefreshToken,
  readRefreshToken,
  verifyPkce,
  resolveIdentity,
  mintAccessToken,
} from "@/lib/mcp-oauth/tokens";
import crypto from "crypto";

describe("isAllowedRedirect", () => {
  it("allows claude/anthropic https + localhost", () => {
    expect(isAllowedRedirect("https://claude.ai/cb")).toBe(true);
    expect(isAllowedRedirect("https://x.anthropic.com/cb")).toBe(true);
    expect(isAllowedRedirect("http://localhost:3000/cb")).toBe(true);
    expect(isAllowedRedirect("http://127.0.0.1/cb")).toBe(true);
  });
  it("rejects non-https public, unknown hosts, and garbage", () => {
    expect(isAllowedRedirect("http://claude.ai/cb")).toBe(false); // public must be https
    expect(isAllowedRedirect("https://evil.com/cb")).toBe(false);
    expect(isAllowedRedirect("not a url")).toBe(false);
  });
});

describe("client id sign/verify", () => {
  it("roundtrips redirect_uris", () => {
    const id = makeClientId({ redirect_uris: ["https://claude.ai/cb"], client_name: "Claude" });
    expect(id.startsWith("mcpc_")).toBe(true);
    const info = readClientId(id);
    expect(info?.redirect_uris).toEqual(["https://claude.ai/cb"]);
    expect(info?.client_name).toBe("Claude");
  });
  it("rejects wrong prefix and tampered payload", () => {
    expect(readClientId("nope")).toBeNull();
    const id = makeClientId({ redirect_uris: ["https://claude.ai/cb"] });
    const tampered = "mcpc_" + Buffer.from(JSON.stringify({ redirect_uris: ["https://evil.com"] })).toString("base64url") + ".badsig";
    expect(readClientId(tampered)).toBeNull();
  });
});

describe("auth code (60s, signed)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it("roundtrips while fresh, rejects once expired", () => {
    const code = makeAuthCode({
      personal: false, org_id: "o1", person_id: "p1", client_id: "c1",
      redirect_uri: "https://claude.ai/cb", code_challenge: "ch",
    });
    expect(readAuthCode(code)?.org_id).toBe("o1");
    vi.advanceTimersByTime(61_000);
    expect(readAuthCode(code)).toBeNull();
  });
});

describe("refresh token", () => {
  it("roundtrips and enforces prefix", () => {
    const t = makeRefreshToken({ personal: true, auth_user_id: "a1", client_id: "c1" });
    expect(t.startsWith("mcpr_")).toBe(true);
    expect(readRefreshToken(t)?.auth_user_id).toBe("a1");
    expect(readRefreshToken("amk_x")).toBeNull();
  });
});

describe("verifyPkce (S256)", () => {
  it("accepts the matching verifier, rejects a wrong one", () => {
    const verifier = "the-verifier-string";
    const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
    expect(verifyPkce(verifier, challenge)).toBe(true);
    expect(verifyPkce("wrong", challenge)).toBe(false);
    expect(verifyPkce("", challenge)).toBe(false);
  });
});

describe("resolveIdentity + mintAccessToken", () => {
  beforeEach(() => { inserts.length = 0; });
  it("resolveIdentity returns auth user + org count", async () => {
    identityPerson = { auth_user_id: "auth-1" };
    orgCount = 3;
    const r = await resolveIdentity("p1");
    expect(r?.authUserId).toBe("auth-1");
    expect(r?.orgCount).toBe(3);
  });
  it("resolveIdentity handles a person with no auth user", async () => {
    identityPerson = { auth_user_id: null };
    const r = await resolveIdentity("p1");
    expect(r).toEqual({ authUserId: null, orgCount: 1 });
  });
  it("mintAccessToken inserts a personal amk_ key", async () => {
    const out = await mintAccessToken({ personal: true, auth_user_id: "a1", client_id: "c1" });
    expect(out?.access_token.startsWith("amk_")).toBe(true);
    expect(out?.expires_in).toBeGreaterThan(0);
    const row = (inserts[0] as { row: Record<string, unknown> }).row;
    expect(row.is_personal).toBe(true);
    expect(row.org_id).toBeNull();
  });
  it("mintAccessToken inserts an org-scoped key", async () => {
    const out = await mintAccessToken({ personal: false, org_id: "o1", person_id: "p1", client_id: "c1" });
    expect(out?.access_token.startsWith("amk_")).toBe(true);
    const row = (inserts[0] as { row: Record<string, unknown> }).row;
    expect(row.org_id).toBe("o1");
    expect(row.person_id).toBe("p1");
  });
});
