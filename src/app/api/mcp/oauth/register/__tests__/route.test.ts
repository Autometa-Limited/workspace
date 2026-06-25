import { describe, it, expect } from "vitest";
import { POST } from "../route";

const jsonReq = (body: unknown) => ({ json: async () => body }) as never;

describe("oauth Dynamic Client Registration (RFC 7591)", () => {
  it("issues a signed mcpc_ client_id for an allowed (Claude) redirect", async () => {
    const res = await POST(
      jsonReq({
        redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
        client_name: "Claude",
      }),
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.client_id).toMatch(/^mcpc_/);
    expect(json.token_endpoint_auth_method).toBe("none");
    expect(json.redirect_uris).toEqual([
      "https://claude.ai/api/mcp/auth_callback",
    ]);
  });

  it("allows a localhost desktop redirect", async () => {
    const res = await POST(
      jsonReq({ redirect_uris: ["http://localhost:3118/callback"] }),
    );
    expect(res.status).toBe(201);
  });

  it("rejects an empty redirect_uris list", async () => {
    const res = await POST(jsonReq({ redirect_uris: [] }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_redirect_uri");
  });

  it("rejects a disallowed redirect host", async () => {
    const res = await POST(
      jsonReq({ redirect_uris: ["https://evil.example.com/cb"] }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_redirect_uri");
  });

  it("rejects a non-https, non-localhost redirect", async () => {
    const res = await POST(
      jsonReq({ redirect_uris: ["http://claude.ai/cb"] }),
    );
    expect(res.status).toBe(400);
  });

  it("400s on an invalid JSON body", async () => {
    const res = await POST(
      {
        json: async () => {
          throw new Error("bad json");
        },
      } as never,
    );
    expect(res.status).toBe(400);
  });
});
