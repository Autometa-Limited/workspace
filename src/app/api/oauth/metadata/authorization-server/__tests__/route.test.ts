import { describe, it, expect } from "vitest";
import { GET } from "../route";

const req = (url: string) => ({ url }) as never;

describe("oauth authorization-server metadata (RFC 8414)", () => {
  it("advertises register/authorize/token on the request origin", async () => {
    const res = await GET(
      req("https://app.test/.well-known/oauth-authorization-server"),
    );
    const json = await res.json();
    expect(json.issuer).toBe("https://app.test");
    expect(json.registration_endpoint).toBe(
      "https://app.test/api/mcp/oauth/register",
    );
    expect(json.authorization_endpoint).toBe(
      "https://app.test/api/mcp/oauth/authorize",
    );
    expect(json.token_endpoint).toBe("https://app.test/api/mcp/oauth/token");
    expect(json.code_challenge_methods_supported).toContain("S256");
    expect(json.grant_types_supported).toContain("authorization_code");
    expect(json.grant_types_supported).toContain("refresh_token");
  });
});
