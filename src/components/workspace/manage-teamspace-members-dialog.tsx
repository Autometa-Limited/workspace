"use client";

import { useEffect, useState, useTransition } from "react";
import { Clock, UserPlus, X } from "lucide-react";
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
  getTeamspaceMembers,
  getWorkspaceOrgPeople,
  addTeamspaceMember,
  removeTeamspaceMember,
  inviteTeamspaceMemberByEmail,
  getTeamspacePendingInvites,
  cancelTeamspaceInvite,
} from "@/lib/actions/workspace";

interface Member {
  person_id: string;
  name: string;
  email: string;
  avatar_url: string | null;
}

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

// Manage the explicit member list of an existing teamspace. Lists current
// members and lets an admin add anyone else from the org or remove an
// existing member. Backed by the teamspace-member server actions in
// src/lib/actions/workspace.ts.
interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teamspaceId: string;
  teamspaceName: string;
}

export function ManageTeamspaceMembersDialog({
  open,
  onOpenChange,
  teamspaceId,
  teamspaceName,
}: Props) {
  const [members, setMembers] = useState<Member[]>([]);
  const [people, setPeople] = useState<OrgPerson[]>([]);
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [loading, setLoading] = useState(false);
  const [pending, startTransition] = useTransition();
  const [email, setEmail] = useState("");
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    if (!open) {
      setMembers([]);
      setPeople([]);
      setInvites([]);
      return;
    }
    setLoading(true);
    // Serialised on purpose: these actions call getCurrentUser(), which reads
    // auth cookies, and overlapping cookie reads from parallel server actions
    // are flaky under Next 16 Turbopack. Sequential calls stay reliable.
    (async () => {
      try {
        const current = await getTeamspaceMembers(teamspaceId);
        setMembers(current);
        const org = await getWorkspaceOrgPeople();
        setPeople(org);
        const pendingInvites = await getTeamspacePendingInvites(teamspaceId);
        setInvites(pendingInvites);
      } catch (err) {
        console.error("[ManageTeamspaceMembers] load failed", err);
      } finally {
        setLoading(false);
      }
    })();
  }, [open, teamspaceId]);

  const memberIds = new Set(members.map((m) => m.person_id));
  const candidates = people.filter((p) => !memberIds.has(p.id));

  const handleAdd = (p: OrgPerson) => {
    startTransition(async () => {
      const ok = await addTeamspaceMember(teamspaceId, p.id);
      if (ok) {
        setMembers((prev) => [
          ...prev,
          {
            person_id: p.id,
            name: p.name,
            email: p.email ?? "",
            avatar_url: p.avatar_url,
          },
        ]);
      }
    });
  };

  const handleInviteByEmail = async () => {
    const value = email.trim();
    if (!value || inviting) return;
    setInviting(true);
    try {
      const res = await inviteTeamspaceMemberByEmail(teamspaceId, value);
      if (res.status === "added") {
        toast.success(`Added ${value}`);
        setEmail("");
        // Refresh the members list so the newly-added person shows up.
        try {
          const current = await getTeamspaceMembers(teamspaceId);
          setMembers(current);
        } catch (err) {
          console.error("[ManageTeamspaceMembers] refresh failed", err);
        }
      } else if (res.status === "invited") {
        toast.success(`Invite sent to ${value}`);
        setEmail("");
        // Refresh the pending list so the new invite shows up immediately.
        try {
          const pendingInvites = await getTeamspacePendingInvites(teamspaceId);
          setInvites(pendingInvites);
        } catch (err) {
          console.error("[ManageTeamspaceMembers] invite refresh failed", err);
        }
      } else {
        toast.error(res.message ?? "Couldn't add this person.");
      }
    } finally {
      setInviting(false);
    }
  };

  const handleRemove = (personId: string) => {
    startTransition(async () => {
      const ok = await removeTeamspaceMember(teamspaceId, personId);
      if (ok) {
        setMembers((prev) => prev.filter((m) => m.person_id !== personId));
      }
    });
  };

  const handleCancelInvite = (inviteId: string) => {
    startTransition(async () => {
      const ok = await cancelTeamspaceInvite(inviteId);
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
            <UserPlus className="h-4 w-4" />
            Members of "{teamspaceName}"
          </DialogTitle>
          <DialogDescription>
            Control who can see this teamspace. Add or remove people below.
          </DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="text-xs text-muted-foreground py-2">Loading…</div>
        )}

        {!loading && (
          <div className="space-y-4">
            {/* Current members */}
            <div className="space-y-1">
              <div className="text-xs text-muted-foreground mb-1">
                Current members
              </div>
              {members.length === 0 && (
                <div className="text-xs text-muted-foreground py-1">
                  No explicit members yet.
                </div>
              )}
              {members.map((m) => (
                <div
                  key={m.person_id}
                  className="flex items-center gap-2 py-1.5 px-1 rounded hover:bg-muted/50"
                >
                  <Avatar className="h-7 w-7">
                    {m.avatar_url && <AvatarImage src={m.avatar_url} />}
                    <AvatarFallback>{(m.name || "?")[0]}</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm truncate">{m.name}</div>
                    {m.email && (
                      <div className="text-xs text-muted-foreground truncate">
                        {m.email}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => handleRemove(m.person_id)}
                    disabled={pending}
                    title="Remove"
                    className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-destructive hover:bg-muted"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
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

            {/* Add people */}
            <div className="space-y-1 border-t pt-3">
              <div className="text-xs text-muted-foreground mb-1">
                Add people
              </div>
              {candidates.length === 0 && (
                <div className="text-xs text-muted-foreground py-1">
                  Everyone is already a member.
                </div>
              )}
              <div className="max-h-48 overflow-y-auto">
                {candidates.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleAdd(p)}
                    disabled={pending}
                    className="w-full flex items-center gap-2 px-1 py-1.5 hover:bg-muted text-sm text-left rounded"
                  >
                    <Avatar className="h-6 w-6">
                      {p.avatar_url && <AvatarImage src={p.avatar_url} />}
                      <AvatarFallback>{(p.name || "?")[0]}</AvatarFallback>
                    </Avatar>
                    <span className="flex-1 min-w-0 truncate">{p.name}</span>
                    <UserPlus className="h-3.5 w-3.5 text-muted-foreground" />
                  </button>
                ))}
              </div>
            </div>

            {/* Invite by email */}
            <div className="space-y-1 border-t pt-3">
              <div className="text-xs text-muted-foreground mb-1">
                Add by email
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
                Existing members are added instantly. New people get an email
                invite to sign in.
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
