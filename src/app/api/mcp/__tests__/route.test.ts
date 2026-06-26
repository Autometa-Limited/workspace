import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
  validateApiKey: vi.fn(),
  executeTool: vi.fn(),
  rateCheck: vi.fn(() => ({ allowed: true, remaining: 99, resetMs: 60000 })),
  logInserts: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/actions/api-keys", () => ({ validateApiKey: h.validateApiKey }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(async () => ({
    from: (table: string) => ({
      insert: (payload: Record<string, unknown>) => {
        if (table === "mcp_call_log") h.logInserts.push(payload);
        return Promise.resolve({ error: null });
      },
    }),
  })),
}));

// The audit log is fire-and-forget (void logMcpCall) — flush microtasks so the
// insert lands before we assert on h.logInserts.
const flush = () => new Promise((r) => setTimeout(r, 0));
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
  h.logInserts.length = 0;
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

// ── Exact messages / status codes / headers — pins the response contract so a
// mutated error string, status number, or rate-limit header is caught. ────────
describe("POST /api/mcp — exact error contract", () => {
  it("GET 401 messages (missing header, then invalid-key fallback)", async () => {
    expect((await (await GET(req({}))).json()).error).toBe(
      "Missing x-api-key header",
    );
    h.validateApiKey.mockResolvedValue({ valid: false }); // no .error → fallback
    const res = await GET(req(ORG_KEY));
    expect((await res.json()).error).toBe("Invalid API key");
    expect(res.headers.get("WWW-Authenticate")).toContain(
      "oauth-protected-resource",
    );
  });

  it("POST 401 messages (missing key, invalid-key fallback)", async () => {
    const noKey = await POST(req({ body: {} }));
    expect(noKey.status).toBe(401);
    expect((await noKey.json()).error).toBe(
      "Missing API key (use x-api-key or Authorization: Bearer)",
    );
    h.validateApiKey.mockResolvedValue({ valid: false });
    expect((await (await POST(req({ ...ORG_KEY, body: {} }))).json()).error).toBe(
      "Invalid API key",
    );
  });

  it("429 exact message + Retry-After (ceil(resetMs/1000)) + remaining 0", async () => {
    h.rateCheck.mockReturnValue({ allowed: false, remaining: 0, resetMs: 5000 });
    const res = await POST(req({ ...ORG_KEY, body: { tool: "list_pages" } }));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe("Rate limit exceeded. Try again later.");
    expect(res.headers.get("Retry-After")).toBe("5");
    expect(res.headers.get("X-RateLimit-Remaining")).toBe("0");
  });

  it("400 messages (invalid JSON, missing tool)", async () => {
    expect((await (await POST(req({ ...ORG_KEY }))).json()).error).toBe(
      "Invalid JSON body",
    );
    expect(
      (await (await POST(req({ ...ORG_KEY, body: { args: {} } }))).json()).error,
    ).toBe("Missing 'tool' in request body");
  });

  it("200 success carries remaining-header from the limiter", async () => {
    const res = await POST(
      req({ ...ORG_KEY, body: { tool: "list_pages", args: {} } }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("X-RateLimit-Remaining")).toBe("99");
  });

  it("500 exact message on tool throw", async () => {
    h.executeTool.mockRejectedValue(new Error("boom"));
    const res = await POST(req({ ...ORG_KEY, body: { tool: "list_pages" } }));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("Tool execution failed");
  });
});

// ── JSON-RPC envelope fields (protocol/version/codes/content type). ──────────
describe("POST /api/mcp — JSON-RPC envelope", () => {
  const rpc = (method: string, params?: unknown, id: unknown = 1) =>
    req({ ...ORG_KEY, body: { jsonrpc: "2.0", id, method, params } });

  it("initialize: protocol + capabilities + serverInfo", async () => {
    const json = await (await POST(rpc("initialize"))).json();
    expect(json.jsonrpc).toBe("2.0");
    expect(json.id).toBe(1);
    expect(json.result.protocolVersion).toBe("2024-11-05");
    expect(json.result.capabilities.tools).toEqual({});
    expect(json.result.serverInfo).toEqual({
      name: "workspace",
      version: "1.0.0",
    });
  });

  it("tools/list inputSchema is an open object schema", async () => {
    const t = (await (await POST(rpc("tools/list"))).json()).result.tools[0];
    expect(t.inputSchema.type).toBe("object");
    expect(t.inputSchema.additionalProperties).toBe(true);
  });

  it("tools/call success is a text content block; objects are pretty-printed", async () => {
    h.executeTool.mockResolvedValue({ data: "hi" });
    let r = (await (await POST(rpc("tools/call", { name: "x", arguments: {} }))).json())
      .result;
    expect(r.content[0].type).toBe("text");
    expect(r.content[0].text).toBe("hi");
    expect(r.isError).toBeUndefined();

    h.executeTool.mockResolvedValue({ data: { a: 1 } });
    r = (await (await POST(rpc("tools/call", { name: "x" }))).json()).result;
    expect(r.content[0].text).toBe(JSON.stringify({ a: 1 }, null, 2));
  });

  it("error codes + id fallback (invalid request, method not found, internal)", async () => {
    expect((await (await POST(rpc("tools/call", {}))).json()).error.code).toBe(
      -32600,
    );
    const unknown = await (await POST(rpc("bogus", undefined, 7))).json();
    expect(unknown.error.code).toBe(-32601);
    expect(unknown.error.message).toBe("Unknown method: bogus");
    expect(unknown.id).toBe(7);

    h.executeTool.mockRejectedValue(new Error("kaboom"));
    const internal = await (await POST(rpc("tools/call", { name: "x" }))).json();
    expect(internal.error.code).toBe(-32603);
    expect(internal.error.message).toBe("kaboom");
  });
});

// ── Audit log (mcp_call_log) payload — key id, client IP, UA, status, truncation. ─
describe("POST /api/mcp — audit logging", () => {
  it("logs key id, x-forwarded-for first hop, UA, tool, status 200", async () => {
    await POST(
      req({
        headers: {
          "x-api-key": "amk_valid",
          "x-forwarded-for": "1.2.3.4, 9.9.9.9",
          "user-agent": "claude",
        },
        body: { tool: "list_pages", args: { a: 1 } },
      }),
    );
    await flush();
    expect(h.logInserts).toHaveLength(1);
    expect(h.logInserts[0]).toMatchObject({
      tool_name: "list_pages",
      api_key_id: "key1",
      ip_address: "1.2.3.4",
      user_agent: "claude",
      http_status: 200,
    });
  });

  it("falls back to x-real-ip when there's no x-forwarded-for", async () => {
    await POST(
      req({
        headers: { "x-api-key": "amk_valid", "x-real-ip": "5.6.7.8" },
        body: { tool: "list_pages" },
      }),
    );
    await flush();
    expect(h.logInserts[0].ip_address).toBe("5.6.7.8");
  });

  it("logs http_status 500 + the thrown message", async () => {
    h.executeTool.mockRejectedValue(new Error("boom"));
    await POST(req({ ...ORG_KEY, body: { tool: "list_pages" } }));
    await flush();
    expect(h.logInserts[0]).toMatchObject({ http_status: 500, error: "boom" });
  });

  it("truncates an oversized response payload", async () => {
    h.executeTool.mockResolvedValue({ data: "x".repeat(20_000) });
    await POST(req({ ...ORG_KEY, body: { tool: "list_pages" } }));
    await flush();
    const logged = h.logInserts[0].response as {
      _truncated?: boolean;
      preview?: string;
    };
    expect(logged._truncated).toBe(true);
    expect(logged.preview?.length).toBe(10_000);
  });

  it("marks a circular response as truncated/circular", async () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    h.executeTool.mockResolvedValue({ data: circular });
    await POST(req({ ...ORG_KEY, body: { tool: "list_pages" } }));
    await flush();
    expect(h.logInserts[0].response).toEqual({
      _truncated: true,
      reason: "circular",
    });
  });

  it("log carries org id, actor person id, and a sane duration", async () => {
    await POST(req({ ...ORG_KEY, body: { tool: "list_pages" } }));
    await flush();
    expect(h.logInserts[0]).toMatchObject({ org_id: "o1", actor_person_id: "p1" });
    const dur = h.logInserts[0].duration_ms as number;
    expect(dur).toBeGreaterThanOrEqual(0);
    expect(dur).toBeLessThan(60_000); // elapsed (now - startedAt), not now + startedAt
  });

  it("legacy non-Error throw logs the 'Tool execution failed' fallback", async () => {
    h.executeTool.mockRejectedValue("string-failure"); // not an Error instance
    const res = await POST(req({ ...ORG_KEY, body: { tool: "list_pages" } }));
    expect(res.status).toBe(500);
    await flush();
    expect(h.logInserts[0]).toMatchObject({
      http_status: 500,
      error: "Tool execution failed",
    });
  });
});

// ── Extra contract assertions that kill the remaining route mutants. ─────────
describe("POST /api/mcp — JSON-RPC contract edges", () => {
  const rpc = (method: string, params?: unknown, id: unknown = 1) =>
    req({ ...ORG_KEY, body: { jsonrpc: "2.0", id, method, params } });

  it("tools/call defaults arguments to {} and logs status 200 + duration", async () => {
    h.executeTool.mockResolvedValue({ data: "ok" });
    await POST(rpc("tools/call", { name: "x" })); // no `arguments`
    expect(h.executeTool).toHaveBeenCalledWith(
      "x",
      {},
      expect.any(Object),
      expect.any(Object),
    );
    await flush();
    expect(h.logInserts[0].http_status).toBe(200);
    expect(h.logInserts[0].duration_ms as number).toBeLessThan(60_000);
  });

  it("tools/call error result is a text block (not isError-only)", async () => {
    h.executeTool.mockResolvedValue({ error: "nope" });
    const r = (await (await POST(rpc("tools/call", { name: "x" }))).json()).result;
    expect(r.isError).toBe(true);
    expect(r.content[0].type).toBe("text");
    expect(r.content[0].text).toBe("Error: nope");
  });

  it("tools/call without a name → exact 'Missing tool name', id preserved (incl. 0)", async () => {
    const j = await (await POST(rpc("tools/call", {}))).json();
    expect(j.error.code).toBe(-32600);
    expect(j.error.message).toBe("Missing tool name");
    // id ?? null must preserve a falsy-but-present id like 0.
    const zero = await (await POST(rpc("tools/call", {}, 0))).json();
    expect(zero.id).toBe(0);
  });

  it("internal error from a non-Error throw → 'Internal error'", async () => {
    h.executeTool.mockRejectedValue("boom-string");
    const j = await (await POST(rpc("tools/call", { name: "x" }))).json();
    expect(j.error.code).toBe(-32603);
    expect(j.error.message).toBe("Internal error");
  });

  it("'initialized' / 'notifications/initialized' return an empty result envelope", async () => {
    const a = await (await POST(rpc("initialized", undefined, 1))).json();
    expect(a).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
    const b = await (await POST(rpc("notifications/initialized", undefined, 2))).json();
    expect(b).toEqual({ jsonrpc: "2.0", id: 2, result: {} });
  });
});
