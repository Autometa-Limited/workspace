import { NextRequest, NextResponse } from "next/server";
import { makeClientId, isAllowedRedirect } from "@/lib/mcp-oauth/tokens";

// OAuth 2.0 Dynamic Client Registration (RFC 7591). Stateless: the returned
// client_id is a signed envelope carrying the redirect_uris, so no table is
// needed. This is the endpoint Claude's "Couldn't register" error was hitting.
export async function POST(request: NextRequest) {
  let body: { redirect_uris?: unknown; client_name?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid_client_metadata", error_description: "Invalid JSON" },
      { status: 400 },
    );
  }

  const redirectUris = Array.isArray(body.redirect_uris)
    ? body.redirect_uris.filter((u): u is string => typeof u === "string")
    : [];

  if (redirectUris.length === 0) {
    return NextResponse.json(
      {
        error: "invalid_redirect_uri",
        error_description: "At least one redirect_uri is required",
      },
      { status: 400 },
    );
  }

  // Only allow known-good redirect hosts (Claude domains + localhost). This
  // bounds who can ever receive an auth code.
  const bad = redirectUris.find((u) => !isAllowedRedirect(u));
  if (bad) {
    return NextResponse.json(
      {
        error: "invalid_redirect_uri",
        error_description: `redirect_uri not allowed: ${bad}`,
      },
      { status: 400 },
    );
  }

  const clientName =
    typeof body.client_name === "string" ? body.client_name : undefined;
  const clientId = makeClientId({
    redirect_uris: redirectUris,
    client_name: clientName,
  });

  return NextResponse.json(
    {
      client_id: clientId,
      // Public client (PKCE) — no secret issued.
      token_endpoint_auth_method: "none",
      redirect_uris: redirectUris,
      client_name: clientName,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
