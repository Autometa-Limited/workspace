"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plug, Key, Plus, Copy, Check, Ban, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  createApiKey,
  revokeApiKey,
  type ApiKey,
} from "@/lib/actions/api-keys";
import { useConfirm } from "@/components/workspace/confirm-dialog";

interface IntegrationsClientProps {
  apiKeys: ApiKey[];
}

// Locale/timezone-stable date formatter. `toLocaleDateString()` uses the
// runtime's locale + timezone, so the server (e.g. en-GB/UTC) and the browser
// (e.g. en-US/local) render different strings → React hydration mismatch. A
// fixed locale + UTC makes both sides produce the same output.
export const fmtDate = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));

export function IntegrationsClient({ apiKeys }: IntegrationsClientProps) {
  const router = useRouter();
  const confirm = useConfirm();
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [keyName, setKeyName] = useState("");
  // "org": scoped to this one org (role frozen). "personal": a PAT bound to your
  // identity — one key for ALL your orgs, role resolved per org on each call.
  const [keyMode, setKeyMode] = useState<"org" | "personal">("org");
  const [newKey, setNewKey] = useState<string | null>(null);
  const [newKeyMode, setNewKeyMode] = useState<"org" | "personal">("org");
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const copyToClipboard = async (text: string, field: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch (err) {
      console.error("Failed to copy:", err);
    }
  };

  const handleCreateKey = async () => {
    setIsCreating(true);
    setCreateError(null);
    try {
      const isPersonal = keyMode === "personal";
      const result = await createApiKey(
        keyName.trim() || (isPersonal ? "Claude Code (all orgs)" : "Workspace key"),
        isPersonal,
      );
      if (result.success && result.key) {
        setNewKey(result.key);
        setNewKeyMode(keyMode);
        setKeyName("");
        router.refresh();
      } else {
        setCreateError(result.error || "Failed to create key");
      }
    } catch (err) {
      console.error("Failed to create API key:", err);
      setCreateError("Failed to create key");
    } finally {
      setIsCreating(false);
    }
  };

  const handleRevokeKey = async (keyId: string) => {
    if (
      !(await confirm({
        title: "Revoke this key?",
        description:
          "It stops working immediately and can't be re-enabled — you'd need to create a new one.",
        destructive: true,
        confirmLabel: "Revoke",
      }))
    ) {
      return;
    }
    await revokeApiKey(keyId);
    router.refresh();
  };

  // The endpoint is whatever origin this workspace is served from. On the
  // server (first render) there's no `window`, so fall back to a relative path
  // until the client hydrates.
  const origin =
    typeof window !== "undefined" ? window.location.origin : "";
  const mcpEndpoint = `${origin}/api/mcp`;

  // A ready-to-paste MCP client config (Claude Desktop / Cursor / Claude Code).
  const clientConfig = JSON.stringify(
    {
      mcpServers: {
        "autometa-workspace": {
          type: "http",
          url: mcpEndpoint,
          headers: {
            "x-api-key": newKey || "YOUR_API_KEY",
          },
        },
      },
    },
    null,
    2,
  );

  // The easiest path: one Claude Code CLI command that registers this MCP
  // server (HTTP transport + the API key as a header). Paste into a terminal.
  // NOTE: "workspace" is a reserved server name in Claude Code, so we register
  // under "autometa-workspace" instead.
  const claudeCmd = `claude mcp add --transport http autometa-workspace ${mcpEndpoint} --header "x-api-key: ${newKey || "YOUR_API_KEY"}"`;

  // A ready-to-paste curl snippet that lists teamspaces through the MCP API.
  const curlSnippet = [
    `curl -s -X POST "${mcpEndpoint}" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -H "x-api-key: ${newKey || "YOUR_API_KEY"}" \\`,
    `  -d '{"tool":"list_teamspaces","args":{}}'`,
  ].join("\n");

  const activeKeys = apiKeys.filter((k) => k.is_active);

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6 md:p-10">
      <div className="flex items-center gap-3">
        <Plug className="h-6 w-6 text-muted-foreground" />
        <div>
          <h1 className="text-2xl font-semibold">Integrations</h1>
          <p className="text-sm text-muted-foreground">
            Generate an API key and connect this workspace to Claude or any
            other MCP client.
          </p>
        </div>
      </div>

      {/* Connect to Claude (web & desktop) via OAuth — no API key needed.
          DCR auto-registers the client, so there's nothing to paste but the
          URL; the OAuth flow handles sign-in + consent. */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            Connect to Claude (web &amp; desktop)
          </CardTitle>
          <CardDescription>
            Add this workspace as a custom connector in Claude — no API key
            needed, you sign in once via OAuth. (For the Claude Code CLI, use an
            API key below instead.)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <ol className="ml-4 list-decimal space-y-1 text-sm text-muted-foreground">
            <li>
              In Claude →{" "}
              <span className="font-medium text-foreground">
                Settings → Connectors
              </span>{" "}
              →{" "}
              <span className="font-medium text-foreground">
                Add custom connector
              </span>
              .
            </li>
            <li>Paste the URL below and confirm.</li>
            <li>Sign in + authorize on the workspace consent screen.</li>
          </ol>
          <div className="flex items-center gap-2 rounded-lg border bg-muted/30 p-2">
            <code className="flex-1 truncate px-1 text-sm">{mcpEndpoint}</code>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => copyToClipboard(mcpEndpoint, "oauthUrl")}
            >
              {copiedField === "oauthUrl" ? (
                <>
                  <Check className="mr-1 h-4 w-4" /> Copied
                </>
              ) : (
                <>
                  <Copy className="mr-1 h-4 w-4" /> Copy
                </>
              )}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            The connection shows up as a{" "}
            <span className="font-medium text-foreground">“Claude (OAuth)”</span>{" "}
            key in the list below — revoke it anytime. No manual OAuth Client ID
            is needed (the connector registers automatically).
          </p>
        </CardContent>
      </Card>

      {/* API keys */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">API keys</CardTitle>
          <CardDescription>
            Create a key to authenticate MCP requests to this workspace. The
            full key is shown only once.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* New-key form */}
          <div className="mb-6 space-y-3 rounded-lg border p-4">
            {/* Scope toggle: single org vs PAT across all your orgs */}
            <div>
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                Access
              </p>
              <div className="inline-flex rounded-lg border p-0.5">
                <button
                  type="button"
                  onClick={() => setKeyMode("org")}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    keyMode === "org"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  This org only
                </button>
                <button
                  type="button"
                  onClick={() => setKeyMode("personal")}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    keyMode === "personal"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  All my orgs (PAT)
                </button>
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {keyMode === "org" ? (
                  <>
                    Scoped to this one organization, with your current role
                    frozen into the key.
                  </>
                ) : (
                  <>
                    One key for <span className="font-medium text-foreground">every</span>{" "}
                    organization you belong to. Your access matches each org —
                    owner where you&apos;re an owner, member where you&apos;re a
                    member. Claude picks (or asks) which org per task. Expires in
                    90 days.
                  </>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 space-y-1.5 min-w-[200px]">
                <p className="text-xs font-medium text-muted-foreground">
                  Key name (optional)
                </p>
                <Input
                  placeholder={
                    keyMode === "personal"
                      ? "e.g. Claude Code (all orgs)"
                      : "e.g. Claude Desktop"
                  }
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleCreateKey();
                  }}
                />
              </div>
              <Button onClick={handleCreateKey} disabled={isCreating} size="sm">
                <Plus className="mr-1 h-4 w-4" />
                {isCreating
                  ? "Creating..."
                  : keyMode === "personal"
                    ? "Create PAT"
                    : "Create key"}
              </Button>
            </div>
          </div>

          {createError && (
            <p className="mb-4 text-sm text-destructive">{createError}</p>
          )}

          {/* Newly created key — shown once */}
          {newKey && (
            <div className="mb-4 rounded-lg border border-primary/40 bg-primary/5 p-4">
              <p className="mb-2 text-sm font-medium text-foreground">
                {newKeyMode === "personal"
                  ? "New PAT created — works across all your orgs. Copy it now; it won't be shown again."
                  : "New key created — copy it now. It won't be shown again."}
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 overflow-x-auto rounded-md border bg-background px-3 py-2 font-mono text-sm">
                  {newKey}
                </code>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => copyToClipboard(newKey, "newKey")}
                >
                  {copiedField === "newKey" ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* Existing keys */}
          {activeKeys.length === 0 && !newKey ? (
            <p className="text-sm text-muted-foreground">
              No API keys yet. Create one to get started.
            </p>
          ) : (
            <div className="space-y-2">
              {activeKeys.map((key) => (
                <div
                  key={key.id}
                  className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 p-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Key className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">
                          {key.name || "Workspace key"}
                        </span>
                        {key.is_personal && (
                          <span className="shrink-0 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                            All orgs
                          </span>
                        )}
                        <code className="font-mono text-xs text-muted-foreground">
                          {key.key_prefix}…
                        </code>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Created {fmtDate(key.created_at)}
                        {key.last_used_at && (
                          <>
                            {" · Last used "}
                            {fmtDate(key.last_used_at)}
                          </>
                        )}
                        {key.expires_at && (
                          <>
                            {" · "}
                            {new Date(key.expires_at) < new Date() ? (
                              <span className="font-medium text-destructive">
                                Expired {fmtDate(key.expires_at)}
                              </span>
                            ) : (
                              <>Expires {fmtDate(key.expires_at)}</>
                            )}
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleRevokeKey(key.id)}
                    className="shrink-0 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Ban className="mr-1.5 h-4 w-4" />
                    Revoke
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* MCP connection */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Connect via MCP</CardTitle>
          <CardDescription>
            Point your MCP client (Claude, Cursor, …) at the endpoint below and
            paste your API key to connect.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Endpoint */}
          <div>
            <p className="mb-1 text-sm font-medium">Endpoint URL</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 overflow-x-auto rounded-md bg-muted px-3 py-2 font-mono text-sm">
                {mcpEndpoint}
              </code>
              <Button
                variant="outline"
                size="sm"
                onClick={() => copyToClipboard(mcpEndpoint, "endpoint")}
              >
                {copiedField === "endpoint" ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </Button>
            </div>
            {origin.includes("localhost") && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                This is your local dev address. Once deployed, open the
                production URL here and it&apos;ll show the public endpoint.
              </p>
            )}
          </div>

          {/* Claude Code — one command (easiest) */}
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-sm font-medium">
              <Terminal className="h-4 w-4 text-muted-foreground" />
              Claude Code — one command (easiest)
            </p>
            <p className="mb-2 text-xs text-muted-foreground">
              Paste this in your terminal to add the workspace to Claude Code.
              Replace{" "}
              <code className="rounded bg-muted px-1">YOUR_API_KEY</code> with
              the key above (or create one first).
              {newKeyMode === "personal" && newKey && (
                <>
                  {" "}
                  <span className="font-medium text-foreground">
                    This PAT covers all your orgs
                  </span>{" "}
                  — register it once; Claude resolves the org per task (and asks
                  you when it&apos;s ambiguous).
                </>
              )}
            </p>
            <div className="relative">
              <pre className="overflow-auto rounded-md bg-muted p-4 font-mono text-xs">
                {claudeCmd}
              </pre>
              <Button
                variant="outline"
                size="sm"
                className="absolute right-2 top-2"
                onClick={() => copyToClipboard(claudeCmd, "claudeCmd")}
              >
                {copiedField === "claudeCmd" ? (
                  <>
                    <Check className="mr-1 h-4 w-4" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="mr-1 h-4 w-4" />
                    Copy
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* MCP client config */}
          <div>
            <p className="mb-1 text-sm font-medium">MCP client configuration</p>
            <p className="mb-2 text-xs text-muted-foreground">
              Add this to your client&apos;s MCP config (e.g. <code>.mcp.json</code>{" "}
              or Claude&apos;s settings). Replace{" "}
              <code className="rounded bg-muted px-1">YOUR_API_KEY</code> with
              the key you created above.
            </p>
            <div className="relative">
              <pre className="max-h-72 overflow-auto rounded-md bg-muted p-4 font-mono text-xs">
                {clientConfig}
              </pre>
              <Button
                variant="outline"
                size="sm"
                className="absolute right-2 top-2"
                onClick={() => copyToClipboard(clientConfig, "clientConfig")}
              >
                {copiedField === "clientConfig" ? (
                  <>
                    <Check className="mr-1 h-4 w-4" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="mr-1 h-4 w-4" />
                    Copy
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* curl example */}
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-sm font-medium">
              <Terminal className="h-4 w-4 text-muted-foreground" />
              Test from the terminal
            </p>
            <p className="mb-2 text-xs text-muted-foreground">
              A quick check that your key works — lists the teamspaces in this
              workspace.
            </p>
            <div className="relative">
              <pre className="max-h-72 overflow-auto rounded-md bg-muted p-4 font-mono text-xs">
                {curlSnippet}
              </pre>
              <Button
                variant="outline"
                size="sm"
                className="absolute right-2 top-2"
                onClick={() => copyToClipboard(curlSnippet, "curl")}
              >
                {copiedField === "curl" ? (
                  <>
                    <Check className="mr-1 h-4 w-4" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="mr-1 h-4 w-4" />
                    Copy
                  </>
                )}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
