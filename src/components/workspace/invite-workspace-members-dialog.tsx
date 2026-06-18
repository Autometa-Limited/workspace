"use client";

import { useEffect, useState, useTransition } from "react";
import { Clock, UserPlus, X, Users } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import {
  getWorkspaceOrgPeople,
  inviteWorkspaceMemberByEmail,
  getWorkspacePendingInvites,
  cancelWorkspaceInvite,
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

// Invite people to the WHOLE workspace (org), not a single teamspace. Lists
// current org members (read-only) + pending workspace invites, and invites a
// new person by email. Backed by the workspace-level invite server actions
// (NULL-teamspace rows in workspace_teamspace_invites).
interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceName: string;
}

export function InviteWorkspaceMembersDialog({
  open,
  onOpenChange,
  workspaceName,
}: Props) {
  const [people, setPeople] = useState<OrgPerson[]>([]);
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [loading, setLoading] = useState(false);
  const [pending, startTransition] = useTransition();
  const [email, setEmail] = useState("");
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    if (!open) {
      setPeople([]);
      setInvites([]);
      return;
    }
    setLoading(true);
    // Serialised on purpose — these actions read auth cookies via
    // getCurrentUser(), and overlapping reads are flaky under Next 16 Turbopack.
    (async () => {
      try {
        const org = await getWorkspaceOrgPeople();
        setPeople(org);
        const pendingInvites = await getWorkspacePendingInvites();
        setInvites(pendingInvites);
      } catch (err) {
        console.error("[InviteWorkspaceMembers] load failed", err);
      } finally {
        setLoading(false);
      }
    })();
  }, [open]);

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
          console.error("[InviteWorkspaceMembers] invite refresh failed", err);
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
      if (ok) {
        setInvites((prev) => prev.filter((i) => i.id !== inviteId));
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-4 w-4" />
            Invite to "{workspaceName}"
          </DialogTitle>
          <DialogDescription>
            Invite people to the whole workspace. They join as members and can
            see all workspace pages (teamspace-restricted areas still apply).
          </DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="text-xs text-muted-foreground py-2">Loading…</div>
        )}

        {!loading && (
          <div className="space-y-4">
            {/* Invite by email — primary action, kept at the top */}
            <div className="space-y-1">
              <div className="text-xs text-muted-foreground mb-1">
                Invite by email
              </div>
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
                  className="h-8 text-sm"
                />
                <Button
                  size="sm"
                  onClick={handleInviteByEmail}
                  disabled={inviting || email.trim().length === 0}
                >
                  Invite
                </Button>
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                New people get an email to sign in with Google; their account is
                created automatically and they join this workspace.
              </div>
            </div>

            {/* Pending invites */}
            {invites.length > 0 && (
              <div className="space-y-1 border-t pt-3">
                <div className="text-xs text-muted-foreground mb-1">
                  Pending invites
                </div>
                {invites.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center gap-2 py-1.5 px-1 rounded hover:bg-muted/50"
                  >
                    <Avatar className="h-7 w-7">
                      <AvatarFallback>
                        {(inv.email || "?")[0].toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm truncate">{inv.email}</div>
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        Invited · pending
                      </div>
                    </div>
                    <button
                      onClick={() => handleCancelInvite(inv.id)}
                      disabled={pending}
                      title="Cancel invite"
                      className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-destructive hover:bg-muted"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Current members (read-only) */}
            <div className="space-y-1 border-t pt-3">
              <div className="text-xs text-muted-foreground mb-1">
                Workspace members
              </div>
              {people.length === 0 && (
                <div className="text-xs text-muted-foreground py-1">
                  You're the only member so far.
                </div>
              )}
              <div className="max-h-48 overflow-y-auto">
                {people.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-2 py-1.5 px-1 rounded"
                  >
                    <Avatar className="h-6 w-6">
                      {p.avatar_url && <AvatarImage src={p.avatar_url} />}
                      <AvatarFallback>{(p.name || "?")[0]}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm truncate">{p.name}</div>
                      {p.email && (
                        <div className="text-xs text-muted-foreground truncate">
                          {p.email}
                        </div>
                      )}
                    </div>
                    <UserPlus className="h-3.5 w-3.5 text-transparent" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
