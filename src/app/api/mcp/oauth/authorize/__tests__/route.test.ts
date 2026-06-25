import { describe, it, expect, vi } from "vitest";

// No session by default → exercises the validation + login-redirect branches
// without needing a DB. (Consent/code issuance needs a logged-in user + identity
// resolution, covered indirectly by the token-route tests.)
vi.mock("@/lib/actions/user", () => ({ getCurrentUser: vi.fn(async () => null) }));

import { GET } from "../route";
import { makeClientId } from "@/lib/mcp-oauth/tokens";

const redirect = "https://claude.ai/api/mcp/auth_callback";
const clientId = makeClientId({ redirect_uris: [redirect] });

const req = (qs: string) =>
  ({ url: `https://app.test/api/mcp/oauth/authorize?${qs}` }) as never;

describe("oauth authorize endpoint", () => {
  it("400s on an invalid/forged client_id", async () => {
    const res = await GET(
      req(
        `client_id=bogus&redirect_uri=${encodeURIComponent(redirect)}&response_type=code&code_challenge=abc&code_challenge_method=S256`,
      ),
    );
    expect(res.status).toBe(400);
  });

  it("400s when the redirect_uri isn't registered for the client", async () => {
    const res = await GET(
      req(
        `client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent("https://claude.ai/not-registered")}&response_type=code&code_challenge=abc&code_challenge_method=S256`,
      ),
    );
    expect(res.status).toBe(400);
  });

  it("redirects to /login (preserving return URL) when there's no session", async () => {
    const res = await GET(
      req(
        `client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirect)}&response_type=code&code_challenge=abc&code_challenge_method=S256`,
      ),
    );
    expect([302, 307]).toContain(res.status);
    const loc = res.headers.get("location") ?? "";
    expect(loc).toContain("/login");
    expect(loc).toContain("next=");
  });
});
