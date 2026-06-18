"use client";

import { useEffect, useState, useTransition } from "react";
import { Clock, X } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import {
  getWorkspaceOrgPeople,
  inviteWorkspaceMemberByEmail,
  getWorkspacePendingInvites,
  cancelWorkspaceInvite,
  removeWorkspaceMember,
} from "@/lib/actions/workspace";

interface OrgPerson {
  id: string;
  name: string;
  email: string | null;
  avatar_url: string | null;
}

interface PendingInvite {
  id: string;
  email: string;
  created_at: string;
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
  const [email, setEmail] = useState("");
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

  const handleInviteByEmail = async () => {
    const value = email.trim();
    if (!value || inviting) return;
    setInviting(true);
    try {
      const res = await inviteWorkspaceMemberByEmail(value);
      if (res.status === "invited") {
        toast.success(`Invite sent to ${value}`);
        setEmail("");
        try {
          setInvites(await getWorkspacePendingInvites());
        } catch (err) {
          console.error("[WorkspaceMembersPanel] invite refresh failed", err);
        }
      } else if (res.status === "already_member") {
        toast.info(res.message ?? "Already a member of the workspace.");
        setEmail("");
      } else {
        toast.error(res.message ?? "Couldn't send the invite.");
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
      {/* Invite by email */}
      <div className="space-y-1">
        <div className="mb-1 text-xs text-muted-foreground">Invite by email</div>
        <div className="flex items-center gap-2">
          <Input
            type="email"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleInviteByEmail();
              }
            }}
            disabled={inviting}
            className="h-9 text-sm"
          />
          <Button
            size="sm"
            onClick={handleInviteByEmail}
            disabled={inviting || email.trim().length === 0}
          >
            Invite
          </Button>
        </div>
        <div className="mt-1 text-xs text-muted-foreground">
          New people get an email to sign in with Google; their account is
          created automatically and they join this workspace.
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
                  <button
                    onClick={() => handleRemoveMember(p.id, p.name)}
                    disabled={pending}
                    title="Remove from workspace"
                    aria-label={`Remove ${p.name} from workspace`}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-destructive group-hover:opacity-100"
                  >
                    <X className="h-4 w-4" />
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
