"use client";

/**
 * Page Share dialog — Notion-style per-page permissions UI.
 *
 * Lists every explicit grant on the page (people / teams / public),
 * lets an admin invite more or change levels, and surfaces inherited
 * teamspace access for context. Backed by the page-permissions server
 * actions in src/lib/actions/page-permissions.ts.
 */

import { useEffect, useMemo, useState, useTransition } from "react";
import { Share as ShareIcon } from "@phosphor-icons/react/dist/csr/Share";
import { Globe } from "@phosphor-icons/react/dist/csr/Globe";
import { UsersThree as Users } from "@phosphor-icons/react/dist/csr/UsersThree";
import { MagnifyingGlass as Search } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { X } from "@phosphor-icons/react/dist/csr/X";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";

import {
  grantPagePermission,
  updatePagePermission,
  revokePagePermission,
  getShareDialogBootstrap,
  type PagePermissionRow,
  type PrincipalType,
  type PageAccess,
} from "@/lib/actions/page-permissions";
import {
  listPageShareLinks,
  createPageShareLink,
  revokePageShareLink,
  type PageShareLinkRow,
  type ShareLinkAccess,
} from "@/lib/actions/page-share-links";

interface SearchablePerson {
  id: string;
  name: string;
  avatar_url: string | null;
}
interface SearchableTeam {
  id: string;
  name: string;
}

interface ShareDialogProps {
  pageId: string;
  pageTitle: string;
}

const ACCESS_LABELS: Record<PageAccess, string> = {
  admin: "Full access",
  edit: "Can edit",
  comment: "Can comment",
  read: "Can view",
  none: "No access",
};

export function ShareDialog({ pageId, pageTitle }: ShareDialogProps) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<PagePermissionRow[]>([]);
  const [people, setPeople] = useState<SearchablePerson[]>([]);
  const [teams, setTeams] = useState<SearchableTeam[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [pendingAccess, setPendingAccess] = useState<PageAccess>("read");
  const [shareLinks, setShareLinks] = useState<PageShareLinkRow[]>([]);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  // Pending values for the next Create-link click. Reset to defaults
  // each time the dialog opens so the previous session's choices
  // don't leak forward.
  const [pendingLinkAccess, setPendingLinkAccess] =
    useState<ShareLinkAccess>("read");
  const [pendingLinkExpiry, setPendingLinkExpiry] = useState<string>("");
  const [pendingLinkPassword, setPendingLinkPassword] = useState<string>("");

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    // Serialised on purpose: both server actions call getCurrentUser()
    // which reads auth cookies, and Next.js 16 Turbopack panics on
    // overlapping cookie reads from parallel server actions (the same
    // bug that froze this dialog on the first iteration). Two
    // sequential calls add a few hundred ms but stay reliable.
    (async () => {
      try {
        const ctx = await getShareDialogBootstrap(pageId);
        setRows(ctx.permissions);
        setPeople(ctx.people);
        setTeams(ctx.teams);
        setCanManage(ctx.canManage);
        const links = await listPageShareLinks(pageId);
        setShareLinks(links);
      } catch (err) {
        console.error("[ShareDialog] bootstrap failed", err);
      } finally {
        setLoading(false);
      }
    })();
  }, [open, pageId]);

  // Filter candidate principals not already granted.
  const grantedKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const r of rows) {
      keys.add(`${r.principal_type}:${r.principal_id ?? ""}`);
    }
    return keys;
  }, [rows]);

  const candidates = useMemo(() => {
    if (!search.trim()) return { people: [], teams: [] };
    const q = search.toLowerCase();
    return {
      people: people
        .filter((p) => p.name.toLowerCase().includes(q))
        .filter((p) => !grantedKeys.has(`user:${p.id}`))
        .slice(0, 5),
      teams: teams
        .filter((t) => t.name.toLowerCase().includes(q))
        .filter((t) => !grantedKeys.has(`team:${t.id}`))
        .slice(0, 5),
    };
  }, [search, people, teams, grantedKeys]);

  const publicRow = rows.find((r) => r.principal_type === "public");
  const directRows = rows.filter((r) => r.principal_type !== "public");

  const handleAdd = (
    principalType: PrincipalType,
    principalId: string | null,
  ) => {
    if (!canManage) return;
    startTransition(async () => {
      try {
        const row = await grantPagePermission({
          pageId,
          principal_type: principalType,
          principal_id: principalId,
          access: pendingAccess,
        });
        setRows((prev) => [...prev.filter((r) => r.id !== row.id), row]);
        setSearch("");
      } catch (err) {
        console.error("[ShareDialog] grant failed", err);
      }
    });
  };

  const handleAccessChange = (rowId: string, access: PageAccess) => {
    if (!canManage) return;
    startTransition(async () => {
      try {
        const updated = await updatePagePermission(rowId, access);
        setRows((prev) => prev.map((r) => (r.id === rowId ? updated : r)));
      } catch (err) {
        console.error("[ShareDialog] update failed", err);
      }
    });
  };

  const handleRevoke = (rowId: string) => {
    if (!canManage) return;
    startTransition(async () => {
      try {
        await revokePagePermission(rowId);
        setRows((prev) => prev.filter((r) => r.id !== rowId));
      } catch (err) {
        console.error("[ShareDialog] revoke failed", err);
      }
    });
  };

  const handleTogglePublic = (enabled: boolean) => {
    if (!canManage) return;
    if (enabled) {
      handleAdd("public", null);
    } else if (publicRow) {
      handleRevoke(publicRow.id);
    }
  };

  const handleCreateShareLink = () => {
    if (!canManage) return;
    startTransition(async () => {
      try {
        // Normalize the date input (YYYY-MM-DD) into an ISO timestamp
        // at end-of-day in the user's timezone so a link with expiry
        // "today" survives the rest of the day rather than expiring at
        // midnight UTC. Empty input → no expiry (server stores null).
        let expires_at: string | null = null;
        if (pendingLinkExpiry) {
          const d = new Date(`${pendingLinkExpiry}T23:59:59`);
          if (!Number.isNaN(d.getTime())) expires_at = d.toISOString();
        }
        const link = await createPageShareLink({
          pageId,
          access: pendingLinkAccess,
          expires_at,
          password: pendingLinkPassword || null,
        });
        setShareLinks((prev) => [...prev, link]);
        // Reset pending state so a follow-up create starts clean.
        setPendingLinkAccess("read");
        setPendingLinkExpiry("");
        setPendingLinkPassword("");
      } catch (err) {
        console.error("[ShareDialog] createShareLink failed", err);
      }
    });
  };

  const handleRevokeShareLink = (linkId: string) => {
    if (!canManage) return;
    startTransition(async () => {
      try {
        await revokePageShareLink(linkId);
        setShareLinks((prev) => prev.filter((l) => l.id !== linkId));
      } catch (err) {
        console.error("[ShareDialog] revokeShareLink failed", err);
      }
    });
  };

  const handleCopyShareLink = async (token: string) => {
    const url = `${window.location.origin}/share/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      window.setTimeout(() => setCopiedToken((cur) => (cur === token ? null : cur)), 2000);
    } catch (err) {
      console.error("[ShareDialog] copy failed", err);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          title="Share"
          className="h-7 px-2 flex items-center gap-1 rounded-md text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <ShareIcon className="h-4 w-4" />
          <span className="hidden sm:inline">Share</span>
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Share "{pageTitle}"</DialogTitle>
        </DialogHeader>

        {/* Invite row */}
        {canManage && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Add people or teams"
                  className="pl-8"
                />
              </div>
              <Select
                value={pendingAccess}
                onValueChange={(v) => setPendingAccess(v as PageAccess)}
              >
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["admin", "edit", "comment", "read"] as const).map((a) => (
                    <SelectItem key={a} value={a}>
                      {ACCESS_LABELS[a]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {search.trim() &&
              (candidates.people.length > 0 || candidates.teams.length > 0) && (
                <div className="border rounded-md max-h-48 overflow-y-auto">
                  {candidates.people.map((p) => (
                    <button
                      key={`user-${p.id}`}
                      onClick={() => handleAdd("user", p.id)}
                      disabled={pending}
                      className="w-full flex items-center gap-2 px-2 py-1.5 hover:bg-muted text-sm text-left"
                    >
                      <Avatar className="h-6 w-6">
                        {p.avatar_url && <AvatarImage src={p.avatar_url} />}
                        <AvatarFallback>{p.name[0]}</AvatarFallback>
                      </Avatar>
                      <span>{p.name}</span>
                    </button>
                  ))}
                  {candidates.teams.map((t) => (
                    <button
                      key={`team-${t.id}`}
                      onClick={() => handleAdd("team", t.id)}
                      disabled={pending}
                      className="w-full flex items-center gap-2 px-2 py-1.5 hover:bg-muted text-sm text-left"
                    >
                      <div className="h-6 w-6 rounded-full bg-muted flex items-center justify-center">
                        <Users className="h-3.5 w-3.5" />
                      </div>
                      <span>{t.name}</span>
                    </button>
                  ))}
                </div>
              )}
          </div>
        )}

        {/* Anyone in workspace toggle */}
        <div className="flex items-center justify-between border-t pt-3">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-muted-foreground" />
            <div>
              <div className="text-sm font-medium">Anyone in workspace</div>
              <div className="text-xs text-muted-foreground">
                {publicRow
                  ? `Currently: ${ACCESS_LABELS[publicRow.access]}`
                  : "No public access"}
              </div>
            </div>
          </div>
          {canManage ? (
            publicRow ? (
              <Select
                value={publicRow.access}
                onValueChange={(v) => {
                  if (v === "remove") handleRevoke(publicRow.id);
                  else handleAccessChange(publicRow.id, v as PageAccess);
                }}
              >
                <SelectTrigger className="w-32 h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["admin", "edit", "comment", "read"] as const).map((a) => (
                    <SelectItem key={a} value={a}>
                      {ACCESS_LABELS[a]}
                    </SelectItem>
                  ))}
                  <SelectItem value="remove">Remove</SelectItem>
                </SelectContent>
              </Select>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleTogglePublic(true)}
                disabled={pending}
              >
                Enable
              </Button>
            )
          ) : (
            <span className="text-xs text-muted-foreground">View only</span>
          )}
        </div>

        {/* Public share links (anyone with the URL — no sign-in needed) */}
        <div className="border-t pt-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-muted-foreground" />
              <div>
                <div className="text-sm font-medium">Public link</div>
                <div className="text-xs text-muted-foreground">
                  Anyone with the link can view (no sign-in required)
                </div>
              </div>
            </div>
          </div>
          {canManage && shareLinks.length === 0 && (
            // Inline create form: access level + optional expiry +
            // optional password + Create button. Notion exposes these
            // per-link; we show them together so the user makes one
            // decision and clicks once. Password column is text on
            // purpose so users can verify what they typed before
            // clicking — they don't get a "Show" toggle.
            <div className="space-y-2 px-2 py-1.5 rounded bg-muted/40">
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={pendingLinkAccess}
                  onValueChange={(v) =>
                    setPendingLinkAccess(v as ShareLinkAccess)
                  }
                >
                  <SelectTrigger className="w-32 h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="read">Can view</SelectItem>
                    <SelectItem value="comment">Can comment</SelectItem>
                    <SelectItem value="edit">Can edit</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  type="date"
                  value={pendingLinkExpiry}
                  onChange={(e) => setPendingLinkExpiry(e.target.value)}
                  title="Optional expiry — link stops working after this date"
                  className="h-8 text-xs w-40"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCreateShareLink}
                  disabled={pending}
                  className="h-8 ml-auto"
                >
                  Create link
                </Button>
              </div>
              <Input
                type="text"
                value={pendingLinkPassword}
                onChange={(e) => setPendingLinkPassword(e.target.value)}
                placeholder="Optional password (leave blank for no password)"
                className="h-8 text-xs"
              />
            </div>
          )}
          {shareLinks.map((link) => {
            const url = `${typeof window !== "undefined" ? window.location.origin : ""}/share/${link.token}`;
            const expiresLabel = link.expires_at
              ? (() => {
                  const d = new Date(link.expires_at as string);
                  const past = d.getTime() < Date.now();
                  const date = d.toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  });
                  return past ? `Expired ${date}` : `Expires ${date}`;
                })()
              : null;
            return (
              <div
                key={link.id}
                className="flex flex-col gap-1 px-2 py-1.5 rounded bg-muted/40"
              >
                <div className="flex items-center gap-2">
                  <Input
                    value={url}
                    readOnly
                    onFocus={(e) => e.currentTarget.select()}
                    className="font-mono text-xs h-8"
                  />
                  <span
                    className="text-[11px] text-muted-foreground whitespace-nowrap"
                    title={`Access level: ${link.access}`}
                  >
                    {link.access === "edit"
                      ? "Can edit"
                      : link.access === "comment"
                        ? "Can comment"
                        : "Can view"}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleCopyShareLink(link.token)}
                    className="h-8"
                  >
                    {copiedToken === link.token ? "Copied!" : "Copy"}
                  </Button>
                  {canManage && (
                    <button
                      onClick={() => handleRevokeShareLink(link.id)}
                      disabled={pending}
                      title="Revoke link"
                      className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-destructive hover:bg-muted"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {expiresLabel && (
                  <div className="text-[11px] text-muted-foreground pl-1">
                    {expiresLabel}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Direct grants list */}
        <div className="border-t pt-3 space-y-1">
          <div className="text-xs text-muted-foreground mb-1">
            People with access
          </div>
          {loading && (
            <div className="text-xs text-muted-foreground py-2">Loading…</div>
          )}
          {!loading && directRows.length === 0 && (
            <div className="text-xs text-muted-foreground py-2">
              No explicit access yet — defaults to teamspace ACL.
            </div>
          )}
          {directRows.map((r) => (
            <div
              key={r.id}
              className="flex items-center gap-2 py-1.5 px-1 rounded hover:bg-muted/50"
            >
              {r.principal_type === "user" ? (
                <Avatar className="h-7 w-7">
                  {r.principal_avatar_url && (
                    <AvatarImage src={r.principal_avatar_url} />
                  )}
                  <AvatarFallback>
                    {(r.principal_name ?? "?")[0]}
                  </AvatarFallback>
                </Avatar>
              ) : (
                <div className="h-7 w-7 rounded-full bg-muted flex items-center justify-center">
                  <Users className="h-3.5 w-3.5" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="text-sm truncate">
                  {r.principal_name ?? "Unknown principal"}
                </div>
                <div className="text-xs text-muted-foreground">
                  {r.principal_type === "team" ? "Team" : "Person"}
                </div>
              </div>
              {canManage ? (
                <>
                  <Select
                    value={r.access}
                    onValueChange={(v) =>
                      handleAccessChange(r.id, v as PageAccess)
                    }
                  >
                    <SelectTrigger className="w-32 h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(["admin", "edit", "comment", "read", "none"] as const).map(
                        (a) => (
                          <SelectItem key={a} value={a}>
                            {ACCESS_LABELS[a]}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                  <button
                    onClick={() => handleRevoke(r.id)}
                    disabled={pending}
                    title="Remove"
                    className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-destructive hover:bg-muted"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {ACCESS_LABELS[r.access]}
                </span>
              )}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
