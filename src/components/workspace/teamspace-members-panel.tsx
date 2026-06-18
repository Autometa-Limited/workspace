"use client";

import { useEffect, useState, useTransition } from "react";
import { Clock, UserPlus, X } from "lucide-react";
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

// Inline member management for ONE teamspace: current members (+remove), pending
// invites (+cancel), add existing org people, invite by email. Self-loads on
// mount. Shared by the sidebar dialog and the settings page (one implementation).
export function TeamspaceMembersPanel({
  teamspaceId,
}: {
  teamspaceId: string;
}) {
  const [members, setMembers] = useState<Member[]>([]);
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
        const current = await getTeamspaceMembers(teamspaceId);
        if (!cancelled) setMembers(current);
        const org = await getWorkspaceOrgPeople();
        if (!cancelled) setPeople(org);
        const pendingInvites = await getTeamspacePendingInvites(teamspaceId);
        if (!cancelled) setInvites(pendingInvites);
      } catch (err) {
        console.error("[TeamspaceMembersPanel] load failed", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [teamspaceId]);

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
        try {
          setMembers(await getTeamspaceMembers(teamspaceId));
        } catch (err) {
          console.error("[TeamspaceMembersPanel] refresh failed", err);
        }
      } else if (res.status === "invited") {
        toast.success(`Invite sent to ${value}`);
        setEmail("");
        try {
          setInvites(await getTeamspacePendingInvites(teamspaceId));
        } catch (err) {
          console.error("[TeamspaceMembersPanel] invite refresh failed", err);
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
      if (ok) setMembers((prev) => prev.filter((m) => m.person_id !== personId));
    });
  };

  const handleCancelInvite = (inviteId: string) => {
    startTransition(async () => {
      const ok = await cancelTeamspaceInvite(inviteId);
      if (ok) setInvites((prev) => prev.filter((i) => i.id !== inviteId));
    });
  };

  if (loading) {
    return <div className="py-2 text-xs text-muted-foreground">Loading…</div>;
  }

  return (
    <div className="space-y-4">
      {/* Current members */}
      <div className="space-y-1">
        <div className="mb-1 text-xs text-muted-foreground">Current members</div>
        {members.length === 0 && (
          <div className="py-1 text-xs text-muted-foreground">
            No explicit members yet.
          </div>
        )}
        {members.map((m) => (
          <div
            key={m.person_id}
            className="group flex items-center gap-2 rounded px-1 py-1.5 hover:bg-muted/50"
          >
            <Avatar className="h-7 w-7">
              {m.avatar_url && <AvatarImage src={m.avatar_url} />}
              <AvatarFallback>{(m.name || "?")[0]}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm">{m.name}</div>
              {m.email && (
                <div className="truncate text-xs text-muted-foreground">
                  {m.email}
                </div>
              )}
            </div>
            <button
              onClick={() => handleRemove(m.person_id)}
              disabled={pending}
              title="Remove"
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground opacity-0 hover:bg-muted hover:text-destructive group-hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Pending invites */}
      {invites.length > 0 && (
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

      {/* Add existing people */}
      <div className="space-y-1 border-t pt-3">
        <div className="mb-1 text-xs text-muted-foreground">Add people</div>
        {candidates.length === 0 && (
          <div className="py-1 text-xs text-muted-foreground">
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
              className="flex w-full items-center gap-2 rounded px-1 py-1.5 text-left text-sm hover:bg-muted"
            >
              <Avatar className="h-6 w-6">
                {p.avatar_url && <AvatarImage src={p.avatar_url} />}
                <AvatarFallback>{(p.name || "?")[0]}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <UserPlus className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
          ))}
        </div>
      </div>

      {/* Invite by email */}
      <div className="space-y-1 border-t pt-3">
        <div className="mb-1 text-xs text-muted-foreground">Add by email</div>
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
      </div>
    </div>
  );
}
