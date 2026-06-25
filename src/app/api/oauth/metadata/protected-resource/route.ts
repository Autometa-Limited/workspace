import { NextRequest, NextResponse } from "next/server";

// OAuth 2.0 Protected Resource Metadata (RFC 9728). Served at
// /.well-known/oauth-protected-resource via a rewrite in next.config.ts.
// The MCP endpoint's 401 points here (WWW-Authenticate: resource_metadata),
// and this points back at the authorization server (same origin).
export async function GET(request: NextRequest) {
  const origin = new URL(request.url).origin;
  return NextResponse.json(
    {
      resource: `${origin}/api/mcp`,
      authorization_servers: [origin],
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
