import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
  validateApiKey: vi.fn(),
  executeTool: vi.fn(),
  rateCheck: vi.fn(() => ({ allowed: true, remaining: 99, resetMs: 60000 })),
}));

vi.mock("@/lib/actions/api-keys", () => ({ validateApiKey: h.validateApiKey }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(async () => ({
    from: () => ({ insert: () => Promise.resolve({ error: null }) }),
  })),
}));
vi.mock("../tools", () => ({
  toolDefinitions: [{ name: "list_pages", category: "Workspace", description: "List pages" }],
  executeTool: h.executeTool,
}));
vi.mock("@/lib/rate-limit", () => ({ mcpRateLimiter: { check: h.rateCheck } }));

import { GET, POST } from "@/app/api/mcp/route";

// Minimal NextRequest stub: header lookup + url + json().
function req(opts: { headers?: Record<string, string>; body?: unknown; url?: string }) {
  const headers = new Map(
    Object.entries(opts.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]),
  );
  return {
    url: opts.url ?? "https://app.test/api/mcp",
    headers: { get: (k: string) => headers.get(k.toLowerCase()) ?? null },
    json: async () => {
      if (opts.body === undefined) throw new Error("no body");
      return opts.body;
    },
  } as never;
}

const ORG_KEY = { headers: { "x-api-key": "amk_valid" } };
const orgValidation = {
  valid: true,
  kind: "org",
  personId: "p1",
  orgId: "o1",
  role: "org_owner",
  teamIds: ["t1"],
  apiKeyId: "key1",
};

beforeEach(() => {
  vi.clearAllMocks();
  h.rateCheck.mockReturnValue({ allowed: true, remaining: 99, resetMs: 60000 });
  h.validateApiKey.mockResolvedValue(orgValidation);
  h.executeTool.mockResolvedValue({ data: [{ id: "pg1" }] });
});

describe("GET /api/mcp", () => {
  it("401 without an API key", async () => {
    const res = await GET(req({}));
    expect(res.status).toBe(401);
  });
  it("401 on invalid key", async () => {
    h.validateApiKey.mockResolvedValue({ valid: false, error: "bad" });
    const res = await GET(req(ORG_KEY));
    expect(res.status).toBe(401);
  });
  it("returns tool definitions when authorized", async () => {
    const res = await GET(req(ORG_KEY));
    const json = await res.json();
    expect(json.tools[0].name).toBe("list_pages");
  });
  it("accepts Authorization: Bearer", async () => {
    const res = await GET(req({ headers: { authorization: "Bearer amk_valid" } }));
    expect(res.status).toBe(200);
  });
});

describe("POST /api/mcp — auth + rate limit + legacy", () => {
  it("401 without key, 401 invalid", async () => {
    expect((await POST(req({ body: {} }))).status).toBe(401);
    h.validateApiKey.mockResolvedValue({ valid: false, error: "bad" });
    expect((await POST(req({ ...ORG_KEY, body: {} }))).status).toBe(401);
  });
  it("429 when rate-limited", async () => {
    h.rateCheck.mockReturnValue({ allowed: false, remaining: 0, resetMs: 5000 });
    const res = await POST(req({ ...ORG_KEY, body: { tool: "list_pages" } }));
    expect(res.status).toBe(429);
  });
  it("400 on invalid JSON", async () => {
    const res = await POST(req({ ...ORG_KEY }));
    expect(res.status).toBe(400);
  });
  it("400 when legacy body lacks a tool", async () => {
    const res = await POST(req({ ...ORG_KEY, body: { args: {} } }));
    expect(res.status).toBe(400);
  });
  it("executes a legacy tool call and returns its result", async () => {
    const res = await POST(req({ ...ORG_KEY, body: { tool: "list_pages", args: {} } }));
    const json = await res.json();
    expect(h.executeTool).toHaveBeenCalledWith("list_pages", {}, expect.any(Object), expect.any(Object));
    expect(json.data).toEqual([{ id: "pg1" }]);
  });
  it("500 when the tool throws", async () => {
    h.executeTool.mockRejectedValue(new Error("boom"));
    const res = await POST(req({ ...ORG_KEY, body: { tool: "list_pages" } }));
    expect(res.status).toBe(500);
  });
  it("builds a personal-token context", async () => {
    h.validateApiKey.mockResolvedValue({
      valid: true, kind: "personal", authUserId: "auth1",
      scopeLevel: "read_write", scopedOrgIds: null, apiKeyId: "k2",
    });
    await POST(req({ ...ORG_KEY, body: { tool: "list_pages" } }));
    const ctx = h.executeTool.mock.calls[0][2] as { isPersonal: boolean; authUserId: string };
    expect(ctx.isPersonal).toBe(true);
    expect(ctx.authUserId).toBe("auth1");
  });
});

describe("POST /api/mcp — JSON-RPC", () => {
  const rpc = (method: string, params?: unknown, id: unknown = 1) =>
    req({ ...ORG_KEY, body: { jsonrpc: "2.0", id, method, params } });

  it("initialize returns protocol + serverInfo", async () => {
    const json = await (await POST(rpc("initialize"))).json();
    expect(json.result.serverInfo.name).toBe("workspace");
  });
  it("ping returns empty result", async () => {
    const json = await (await POST(rpc("ping"))).json();
    expect(json.result).toEqual({});
  });
  it("tools/list maps definitions with category prefix", async () => {
    const json = await (await POST(rpc("tools/list"))).json();
    expect(json.result.tools[0].description).toContain("[Workspace]");
  });
  it("tools/call returns content from executeTool", async () => {
    h.executeTool.mockResolvedValue({ data: "hello" });
    const json = await (await POST(rpc("tools/call", { name: "x", arguments: {} }))).json();
    expect(json.result.content[0].text).toBe("hello");
  });
  it("tools/call surfaces tool errors as isError", async () => {
    h.executeTool.mockResolvedValue({ error: "nope" });
    const json = await (await POST(rpc("tools/call", { name: "x" }))).json();
    expect(json.result.isError).toBe(true);
  });
  it("tools/call without a name → invalid request", async () => {
    const json = await (await POST(rpc("tools/call", {}))).json();
    expect(json.error.code).toBe(-32600);
  });
  it("unknown method → method not found", async () => {
    const json = await (await POST(rpc("bogus"))).json();
    expect(json.error.code).toBe(-32601);
  });
  it("resources/list and prompts/list return empty arrays", async () => {
    expect((await (await POST(rpc("resources/list"))).json()).result.resources).toEqual([]);
    expect((await (await POST(rpc("prompts/list"))).json()).result.prompts).toEqual([]);
  });
  it("notification (no id) for unknown method returns {}", async () => {
    // No `id` field at all → treated as a JSON-RPC notification (no response body).
    const res = await POST(
      req({ ...ORG_KEY, body: { jsonrpc: "2.0", method: "something" } }),
    );
    expect(await res.json()).toEqual({});
  });
});
