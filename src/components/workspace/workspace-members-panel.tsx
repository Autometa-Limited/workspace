"use client";

import { useEffect, useState, useTransition } from "react";
import { Clock, X, Hash, Check } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  getWorkspaceOrgPeople,
  inviteWorkspaceMembers,
  listOrgTeamspaces,
  getWorkspacePendingInvites,
  cancelWorkspaceInvite,
  removeWorkspaceMember,
  setWorkspaceMemberExpiry,
} from "@/lib/actions/workspace";
import { AccessExpiryMenu } from "./access-expiry-menu";

// Split a free-text blob of emails on commas / whitespace / newlines.
function parseEmails(raw: string): string[] {
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

interface OrgPerson {
  id: string;
  name: string;
  email: string | null;
  avatar_url: string | null;
  access_expires_at?: string | null;
}

interface PendingInvite {
  id: string;
  email: string;
  created_at: string;
}

interface TeamspaceLite {
  id: string;
  name: string;
  visibility: string;
}

// Inline members + invite UI for the WHOLE workspace (org). Self-loads its data
// on mount. Used both inline on the settings page and inside the sidebar's
// invite dialog (one implementation, two mount points). `canManage` (owner)
// gates the per-member revoke button.
export function WorkspaceMembersPanel({
  canManage = false,
}: {
  canManage?: boolean;
}) {
  const [people, setPeople] = useState<OrgPerson[]>([]);
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<"single" | "bulk">("single");
  const [singleEmail, setSingleEmail] = useState("");
  const [emailsText, setEmailsText] = useState("");
  const [teamspaces, setTeamspaces] = useState<TeamspaceLite[]>([]);
  const [selectedTs, setSelectedTs] = useState<Set<string>>(new Set());
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    // Serialised — these read auth cookies via getCurrentUser(); overlapping
    // reads are flaky under Next 16 Turbopack.
    (async () => {
      try {
        const org = await getWorkspaceOrgPeople();
        if (!cancelled) setPeople(org);
        const pendingInvites = await getWorkspacePendingInvites();
        if (!cancelled) setInvites(pendingInvites);
        const ts = await listOrgTeamspaces();
        if (!cancelled) setTeamspaces(ts);
      } catch (err) {
        console.error("[WorkspaceMembersPanel] load failed", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleTs = (id: string) =>
    setSelectedTs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const list =
    mode === "single" ? parseEmails(singleEmail) : parseEmails(emailsText);

  const handleInvite = async () => {
    if (list.length === 0 || inviting) return;
    setInviting(true);
    try {
      const res = await inviteWorkspaceMembers(list, Array.from(selectedTs));
      if (res.ok) {
        const parts: string[] = [];
        if (res.invited) parts.push(`${res.invited} invited`);
        if (res.added) parts.push(`${res.added} added`);
        toast.success(parts.join(" · ") || "Done");
        setSingleEmail("");
        setEmailsText("");
        setSelectedTs(new Set());
        try {
          setInvites(await getWorkspacePendingInvites());
          setPeople(await getWorkspaceOrgPeople());
        } catch (err) {
          console.error("[WorkspaceMembersPanel] refresh failed", err);
        }
      } else {
        toast.error(res.errors[0] ?? "Couldn't send invites.");
      }
      if (res.errors.length > 0 && res.ok) {
        toast.warning(`${res.errors.length} couldn't be emailed`);
      }
    } finally {
      setInviting(false);
    }
  };

  const handleCancelInvite = (inviteId: string) => {
    startTransition(async () => {
      const ok = await cancelWorkspaceInvite(inviteId);
      if (ok) setInvites((prev) => prev.filter((i) => i.id !== inviteId));
    });
  };

  const handleMemberExpiry = (personId: string, iso: string | null) => {
    startTransition(async () => {
      const ok = await setWorkspaceMemberExpiry(personId, iso);
      if (ok) {
        setPeople((prev) =>
          prev.map((p) =>
            p.id === personId ? { ...p, access_expires_at: iso } : p,
          ),
        );
        toast.success(iso ? "Access expiry set" : "Set to permanent");
      } else {
        toast.error("Couldn't update access.");
      }
    });
  };

  const handleRemoveMember = (personId: string, name: string) => {
    startTransition(async () => {
      // Optimistic remove; restore on failure.
      const prev = people;
      setPeople((p) => p.filter((m) => m.id !== personId));
      const res = await removeWorkspaceMember(personId);
      if (res.ok) {
        toast.success(`Removed ${name || "member"}`);
      } else {
        setPeople(prev);
        toast.error(res.error ?? "Couldn't remove the member.");
      }
    });
  };

  return (
    <div className="space-y-4">
      {/* Invite by email — Single / Bulk modes */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-xs text-muted-foreground">Invite by email</div>
          {/* Single | Bulk segmented toggle */}
          <div className="flex items-center rounded-md border p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode("single")}
              disabled={inviting}
              className={cn(
                "rounded px-2 py-0.5 transition-colors",
                mode === "single"
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Single
            </button>
            <button
              type="button"
              onClick={() => setMode("bulk")}
              disabled={inviting}
              className={cn(
                "rounded px-2 py-0.5 transition-colors",
                mode === "bulk"
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Bulk
            </button>
          </div>
        </div>

        {mode === "single" ? (
          <Input
            type="email"
            placeholder="name@example.com"
            value={singleEmail}
            onChange={(e) => setSingleEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleInvite();
              }
            }}
            disabled={inviting}
            className="h-9 text-sm"
          />
        ) : (
          <textarea
            placeholder={
              "name@example.com, another@example.com\nor one per line"
            }
            value={emailsText}
            onChange={(e) => setEmailsText(e.target.value)}
            disabled={inviting}
            rows={3}
            className="w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring"
          />
        )}

        {/* Which teamspaces this invite can see. ALL teamspaces are listed:
            invite-only ones have a real on/off toggle (tick = grant access);
            public ones are visible to everyone by design, shown as a fixed
            "Everyone" chip so it's clear they can't be restricted per person
            (make them Invite-only on the Teamspace members tab to control). */}
        {teamspaces.length > 0 && (
          <div className="space-y-1">
            <div className="text-xs text-muted-foreground">
              Teamspace access
            </div>
            <div className="flex flex-wrap gap-1.5">
              {teamspaces.map((t) => {
                const isPublic = t.visibility === "public";
                const on = isPublic || selectedTs.has(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => !isPublic && toggleTs(t.id)}
                    disabled={inviting || isPublic}
                    title={
                      isPublic
                        ? "Public — visible to everyone. Make it Invite-only to control access."
                        : on
                          ? "Will get access — click to remove"
                          : "Won't see this — click to grant access"
                    }
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                      isPublic
                        ? "cursor-default border-border bg-muted/60 text-muted-foreground"
                        : on
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {on ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Hash className="h-3 w-3" />
                    )}
                    {t.name}
                    {isPublic && (
                      <span className="text-[10px] opacity-70">· Everyone</span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="text-[11px] text-muted-foreground">
              🔒 Invite-only teamspaces: tick to grant. 🌐 Public ones are seen
              by everyone — make them Invite-only (Teamspace members tab) to
              control who sees them.
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="text-xs text-muted-foreground">
            {mode === "bulk"
              ? "Separate emails with commas, spaces, or new lines."
              : "New people get a Google sign-in email and join this workspace."}
          </div>
          <Button
            size="sm"
            onClick={handleInvite}
            disabled={inviting || list.length === 0}
          >
            {mode === "bulk" && list.length > 1
              ? `Invite ${list.length}`
              : "Invite"}
          </Button>
        </div>
      </div>

      {loading && (
        <div className="py-1 text-xs text-muted-foreground">Loading…</div>
      )}

      {/* Pending invites */}
      {!loading && invites.length > 0 && (
        <div className="space-y-1 border-t pt-3">
          <div className="mb-1 text-xs text-muted-foreground">
            Pending invites
          </div>
          {invites.map((inv) => (
            <div
              key={inv.id}
              className="flex items-center gap-2 rounded px-1 py-1.5 hover:bg-muted/50"
            >
              <Avatar className="h-7 w-7">
                <AvatarFallback>
                  {(inv.email || "?")[0].toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{inv.email}</div>
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock className="h-3 w-3" />
                  Invited · pending
                </div>
              </div>
              <button
                onClick={() => handleCancelInvite(inv.id)}
                disabled={pending}
                title="Cancel invite"
                className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Current members */}
      {!loading && (
        <div className="space-y-1 border-t pt-3">
          <div className="mb-1 text-xs text-muted-foreground">
            Workspace members
          </div>
          {people.length === 0 && (
            <div className="py-1 text-xs text-muted-foreground">
              You're the only member so far.
            </div>
          )}
          <div className="max-h-56 overflow-y-auto">
            {people.map((p) => (
              <div
                key={p.id}
                className="group flex items-center gap-2 rounded px-1 py-1.5 hover:bg-muted/50"
              >
                <Avatar className="h-6 w-6">
                  {p.avatar_url && <AvatarImage src={p.avatar_url} />}
                  <AvatarFallback>{(p.name || "?")[0]}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{p.name}</div>
                  {p.email && (
                    <div className="truncate text-xs text-muted-foreground">
                      {p.email}
                    </div>
                  )}
                </div>
                {canManage && (
                  <AccessExpiryMenu
                    expiresAt={p.access_expires_at ?? null}
                    disabled={pending}
                    onChange={(iso) => handleMemberExpiry(p.id, iso)}
                  />
                )}
                {canManage && (
                  <button
                    onClick={() => handleRemoveMember(p.id, p.name)}
                    disabled={pending}
                    title="Revoke access — remove from workspace"
                    aria-label={`Revoke ${p.name}'s access`}
                    className="flex shrink-0 items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
                  >
                    <X className="h-3.5 w-3.5" /> Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
