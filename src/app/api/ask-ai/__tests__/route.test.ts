import { describe, it, expect, vi, beforeEach } from "vitest";

// The route constructs `new Anthropic({ apiKey })` and calls
// `.messages.create(...)`, then filters `Anthropic.TextBlock` content and
// branches on `err instanceof Anthropic.APIError`. We replace the SDK with a
// class whose instances expose a controllable `messages.create`, plus a static
// `APIError` class so the instanceof check works.
const { messagesCreateMock } = vi.hoisted(() => ({
  messagesCreateMock: vi.fn(),
}));

vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {
    status?: number;
    constructor(message: string, status?: number) {
      super(message);
      this.name = "APIError";
      this.status = status;
    }
  }
  class Anthropic {
    messages = { create: messagesCreateMock };
    static APIError = APIError;
    constructor(_opts: { apiKey: string }) {}
  }
  return { default: Anthropic };
});

// getCurrentUser drives the 401 branch and supplies org_id / org_name.
const { getCurrentUserMock } = vi.hoisted(() => ({
  getCurrentUserMock: vi.fn(),
}));
vi.mock("@/lib/actions/user", () => ({
  getCurrentUser: getCurrentUserMock,
}));

// createAdminClient backs buildWorkspaceContext. We hand back a chainable stub
// whose terminal methods are thenable, so `await admin.from()...limit()`
// resolves to `{ data: [] }`. A flag lets one test make a query throw.
const { createAdminClientMock } = vi.hoisted(() => ({
  createAdminClientMock: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: createAdminClientMock,
}));

import { POST } from "../route";

// Build a chainable query stub. Every chain method returns the same object,
// and the object is awaitable (thenable) resolving to `{ data }`.
function makeQueryChain(data: unknown[] = []) {
  const chain: Record<string, unknown> = {};
  const methods = ["select", "eq", "order", "limit"];
  for (const m of methods) {
    chain[m] = vi.fn(() => chain);
  }
  // Make the chain awaitable.
  (chain as { then: unknown }).then = (
    resolve: (v: { data: unknown[] }) => unknown,
  ) => resolve({ data });
  return chain;
}

function makeAdminClient(opts: { throwOnFrom?: boolean } = {}) {
  return {
    from: vi.fn(() => {
      if (opts.throwOnFrom) {
        throw new Error("boom: admin query failed");
      }
      return makeQueryChain([]);
    }),
  };
}

function makeRequest(body: unknown, raw?: string): Request {
  return new Request("http://localhost/api/ask-ai", {
    method: "POST",
    body: raw !== undefined ? raw : JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  messagesCreateMock.mockReset();
  getCurrentUserMock.mockReset();
  createAdminClientMock.mockReset();

  process.env.ANTHROPIC_API_KEY = "test-key";

  getCurrentUserMock.mockResolvedValue({
    id: "u1",
    org_id: "org1",
    org_name: "Acme",
    name: "Tester",
  });

  createAdminClientMock.mockImplementation(() => makeAdminClient());

  messagesCreateMock.mockResolvedValue({
    content: [{ type: "text", text: "Hello answer" }],
  });
});

describe("POST /api/ask-ai", () => {
  it("returns 500 when ANTHROPIC_API_KEY is missing", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await POST(makeRequest({ question: "hi" }));
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toMatch(/not configured/i);
  });

  it("returns 400 on invalid JSON body", async () => {
    const res = await POST(makeRequest(undefined, "{not json"));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("Invalid request body");
  });

  it("returns 400 when question is missing/empty", async () => {
    const res = await POST(makeRequest({ question: "   " }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("Question is required");
  });

  it("returns 401 when there is no signed-in user", async () => {
    getCurrentUserMock.mockResolvedValue(null);
    const res = await POST(makeRequest({ question: "hi" }));
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe("Not signed in");
  });

  it("returns 200 with an answer in default mode", async () => {
    const res = await POST(
      makeRequest({ question: "What databases exist?", pageTitle: "Home" }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.answer).toBe("Hello answer");
    // Default mode builds workspace context via the admin client.
    expect(createAdminClientMock).toHaveBeenCalled();
  });

  it("returns 200 with an answer in template mode (no context fetch)", async () => {
    messagesCreateMock.mockResolvedValue({
      content: [{ type: "text", text: "# Template" }],
    });
    const res = await POST(
      makeRequest({ question: "make a template", mode: "template" }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.answer).toBe("# Template");
    // Template mode skips the workspace context build entirely.
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("returns 502 when the AI returns empty text", async () => {
    messagesCreateMock.mockResolvedValue({
      content: [{ type: "text", text: "   " }],
    });
    const res = await POST(makeRequest({ question: "hi" }));
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toMatch(/empty/i);
  });

  it("returns 502 when Anthropic throws", async () => {
    messagesCreateMock.mockRejectedValue(new Error("network down"));
    const res = await POST(makeRequest({ question: "hi" }));
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toMatch(/failed to generate/i);
  });

  it("still returns 200 when the context fetch (admin query) throws", async () => {
    createAdminClientMock.mockImplementation(() =>
      makeAdminClient({ throwOnFrom: true }),
    );
    const res = await POST(makeRequest({ question: "who is on the team?" }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.answer).toBe("Hello answer");
  });
});
