import { describe, it, expect } from "vitest";
import { GET } from "../route";

const req = (url: string) => ({ url }) as never;

describe("oauth protected-resource metadata (RFC 9728)", () => {
  it("points the MCP resource back at the same-origin auth server", async () => {
    const res = await GET(
      req("https://app.test/.well-known/oauth-protected-resource"),
    );
    const json = await res.json();
    expect(json.resource).toBe("https://app.test/api/mcp");
    expect(json.authorization_servers).toEqual(["https://app.test"]);
  });
});
