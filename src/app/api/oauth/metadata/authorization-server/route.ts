import { NextRequest, NextResponse } from "next/server";

// OAuth 2.0 Authorization Server Metadata (RFC 8414). Served at
// /.well-known/oauth-authorization-server via a rewrite in next.config.ts.
// Claude's remote MCP connector reads this to discover the register/authorize/
// token endpoints.
export async function GET(request: NextRequest) {
  const origin = new URL(request.url).origin;
  return NextResponse.json(
    {
      issuer: origin,
      authorization_endpoint: `${origin}/api/mcp/oauth/authorize`,
      token_endpoint: `${origin}/api/mcp/oauth/token`,
      registration_endpoint: `${origin}/api/mcp/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["mcp"],
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
