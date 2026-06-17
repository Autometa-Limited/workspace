import { NextRequest, NextResponse } from "next/server";
import { validateApiKey } from "@/lib/actions/api-keys";
import { createAdminClient } from "@/lib/supabase/server";
import { UserContext } from "./types";
import { toolDefinitions, executeTool } from "./tools";
import { mcpRateLimiter } from "@/lib/rate-limit";

// Predictable serverless limits: a single MCP call (+ its DB queries) must not
// run forever and hog a function slot under concurrency. 30s is generous for
// the workspace tools; the platform default (10–15s) could 504 legitimate
// calls when the DB is busy under load.
export const runtime = "nodejs";
export const maxDuration = 30;

// Extract API key from either the custom `x-api-key` header or the standard
// `Authorization: Bearer <key>` header (MCP clients typically use the latter).
function getApiKey(request: NextRequest): string | null {
  const direct = request.headers.get("x-api-key");
  if (direct) return direct;
  const auth = request.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return null;
}

// Build a 401 that points MCP clients (Claude web/desktop) at the OAuth
// discovery document, so an unauthenticated connect kicks off the OAuth flow
// instead of just failing. RFC 9728 / MCP auth.
function unauthorized(request: NextRequest, message: string) {
  const origin = new URL(request.url).origin;
  return NextResponse.json(
    { error: message },
    {
      status: 401,
      headers: {
        "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
      },
    },
  );
}

// Best-effort client IP. Behind a proxy the real client is the FIRST hop of
// x-forwarded-for (subsequent hops are proxies); fall back to x-real-ip.
function getClientIp(request: NextRequest): string | null {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip");
}

// Per-request forensic metadata, logged on every MCP call so a leaked-key
// investigation can answer "which key, from what IP/client, when".
type RequestMeta = {
  apiKeyId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
};

// GET /api/mcp - List available tools (legacy, used by the stdio wrapper)
export async function GET(request: NextRequest) {
  const apiKey = getApiKey(request);

  if (!apiKey) {
    return unauthorized(request, "Missing x-api-key header");
  }

  const validation = await validateApiKey(apiKey);
  if (!validation.valid) {
    return unauthorized(request, validation.error ?? "Invalid API key");
  }

  return NextResponse.json({ tools: toolDefinitions });
}

// JSON-RPC 2.0 error codes
const RPC_INVALID_REQUEST = -32600;
const RPC_METHOD_NOT_FOUND = -32601;
const RPC_INTERNAL_ERROR = -32603;

function rpcError(id: unknown, code: number, message: string) {
  return NextResponse.json({
    jsonrpc: "2.0",
    id: id ?? null,
    error: { code, message },
  });
}

function rpcResult(id: unknown, result: unknown) {
  return NextResponse.json({ jsonrpc: "2.0", id, result });
}

// POST /api/mcp - Dual mode:
// 1) JSON-RPC 2.0 (MCP Streamable HTTP) when body has `jsonrpc: "2.0"`.
// 2) Legacy `{ tool, args }` format — used by curl / the stdio wrapper.
export async function POST(request: NextRequest) {
  const apiKey = getApiKey(request);

  if (!apiKey) {
    return unauthorized(
      request,
      "Missing API key (use x-api-key or Authorization: Bearer)",
    );
  }

  const validation = await validateApiKey(apiKey);
  if (!validation.valid) {
    return unauthorized(request, validation.error ?? "Invalid API key");
  }

  // Rate limit by API key
  const rateLimit = mcpRateLimiter.check(apiKey);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again later." },
      {
        status: 429,
        headers: {
          "Retry-After": String(Math.ceil(rateLimit.resetMs / 1000)),
          "X-RateLimit-Remaining": "0",
        },
      },
    );
  }

  // Personal tokens carry only the auth identity here; the target org + role
  // are resolved per tool call inside executeTool from the request's orgSlug.
  // Org tokens resolve fully at validation time (legacy path).
  const ctx: UserContext =
    validation.kind === "personal"
      ? {
          personId: "",
          orgId: "",
          role: "",
          teamIds: [],
          isPersonal: true,
          authUserId: validation.authUserId,
          scopeLevel: validation.scopeLevel,
          scopedOrgIds: validation.scopedOrgIds,
        }
      : {
          personId: validation.personId!,
          orgId: validation.orgId!,
          role: validation.role!,
          teamIds: validation.teamIds!,
        };

  const requestMeta: RequestMeta = {
    apiKeyId: validation.apiKeyId ?? null,
    ipAddress: getClientIp(request),
    userAgent: request.headers.get("user-agent"),
  };

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // JSON-RPC 2.0 / MCP Streamable HTTP path
  if (
    body &&
    typeof body === "object" &&
    (body as { jsonrpc?: unknown }).jsonrpc === "2.0"
  ) {
    return handleJsonRpc(body as JsonRpcRequest, ctx, requestMeta);
  }

  // Legacy `{ tool, args }` path
  const legacy = body as { tool?: string; args?: Record<string, unknown> };
  const { tool, args = {} } = legacy;

  if (!tool) {
    return NextResponse.json(
      { error: "Missing 'tool' in request body" },
      { status: 400 },
    );
  }

  const startedAt = Date.now();
  try {
    const supabase = await createAdminClient();
    const result = await executeTool(tool, args, ctx, supabase);
    void logMcpCall(supabase, ctx, requestMeta, tool, args, {
      response: result.data,
      error: result.error,
      httpStatus: 200,
      durationMs: Date.now() - startedAt,
    });
    return NextResponse.json(result, {
      headers: {
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    });
  } catch (error) {
    console.error(`Error executing tool ${tool}:`, error);
    const supabase = await createAdminClient();
    void logMcpCall(supabase, ctx, requestMeta, tool, args, {
      error: error instanceof Error ? error.message : "Tool execution failed",
      httpStatus: 500,
      durationMs: Date.now() - startedAt,
    });
    return NextResponse.json(
      { error: "Tool execution failed" },
      { status: 500 },
    );
  }
}

// Fire-and-forget audit logger. Never blocks the response — if the insert
// fails (e.g. mcp_call_log doesn't exist on a stale schema), we just drop the
// log line on the floor. Large payloads are truncated.
type LogExtras = {
  response?: unknown;
  error?: string;
  httpStatus: number;
  durationMs: number;
};

const MAX_JSONB_BYTES = 10_000;

function truncateForLog(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return { _truncated: true, reason: "circular" };
  }
  if (serialized.length <= MAX_JSONB_BYTES) return value;
  return {
    _truncated: true,
    bytes: serialized.length,
    preview: serialized.slice(0, MAX_JSONB_BYTES),
  };
}

async function logMcpCall(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  ctx: UserContext,
  meta: RequestMeta,
  toolName: string,
  args: unknown,
  extras: LogExtras,
): Promise<void> {
  try {
    await supabase.from("mcp_call_log").insert({
      org_id: ctx.orgId || null,
      actor_person_id: ctx.personId || null,
      api_key_id: meta.apiKeyId,
      ip_address: meta.ipAddress,
      user_agent: meta.userAgent,
      tool_name: toolName,
      args: truncateForLog(args),
      response:
        extras.response !== undefined
          ? truncateForLog(extras.response)
          : null,
      error: extras.error ?? null,
      http_status: extras.httpStatus,
      duration_ms: extras.durationMs,
    });
  } catch (err) {
    console.error("[mcp_call_log] insert failed:", err);
  }
}

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

async function handleJsonRpc(
  req: JsonRpcRequest,
  ctx: UserContext,
  meta: RequestMeta,
) {
  const { id, method, params } = req;

  // Notifications (no id) expect no response.
  const isNotification = id === undefined;

  try {
    switch (method) {
      case "initialize": {
        return rpcResult(id, {
          protocolVersion: "2024-11-05",
          capabilities: {
            tools: {},
          },
          serverInfo: {
            name: "workspace",
            version: "1.0.0",
          },
        });
      }

      case "notifications/initialized":
      case "initialized": {
        return NextResponse.json(
          isNotification ? {} : { jsonrpc: "2.0", id, result: {} },
        );
      }

      case "ping": {
        return rpcResult(id, {});
      }

      case "tools/list": {
        // Expose the workspace tools directly (well under any client tool cap).
        return rpcResult(id, {
          tools: toolDefinitions.map((t) => ({
            name: t.name,
            description: `[${t.category}] ${t.description}`,
            inputSchema: {
              type: "object",
              properties: {},
              additionalProperties: true,
            },
          })),
        });
      }

      case "tools/call": {
        const name = params?.name as string | undefined;
        const args = (params?.arguments as Record<string, unknown>) || {};
        if (!name) {
          return rpcError(id, RPC_INVALID_REQUEST, "Missing tool name");
        }

        const supabase = await createAdminClient();
        const startedAt = Date.now();
        const result = await executeTool(name, args, ctx, supabase);
        void logMcpCall(supabase, ctx, meta, name, args, {
          response: result.data,
          error: result.error,
          httpStatus: 200,
          durationMs: Date.now() - startedAt,
        });
        if (result.error) {
          return rpcResult(id, {
            content: [{ type: "text", text: `Error: ${result.error}` }],
            isError: true,
          });
        }
        return rpcResult(id, {
          content: [
            {
              type: "text",
              text:
                typeof result.data === "string"
                  ? result.data
                  : JSON.stringify(result.data, null, 2),
            },
          ],
        });
      }

      // Optional methods MCP clients may probe — return empty lists.
      case "resources/list":
        return rpcResult(id, { resources: [] });
      case "prompts/list":
        return rpcResult(id, { prompts: [] });

      default: {
        if (isNotification) {
          return NextResponse.json({});
        }
        return rpcError(id, RPC_METHOD_NOT_FOUND, `Unknown method: ${method}`);
      }
    }
  } catch (error) {
    console.error(`JSON-RPC error on ${method}:`, error);
    const message = error instanceof Error ? error.message : "Internal error";
    if (isNotification) return NextResponse.json({});
    return rpcError(id, RPC_INTERNAL_ERROR, message);
  }
}
