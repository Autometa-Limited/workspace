"use client";

import { useEffect, useState, useTransition } from "react";
import {
  Search,
  UserPlus,
  ChevronDown,
  Check,
  Globe,
  Lock,
  Clock,
  X,
} from "lucide-react";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  getTeamspaceMembers,
  getWorkspaceOrgPeople,
  addTeamspaceMember,
  inviteTeamspaceMemberByEmail,
  removeTeamspaceMember,
  setTeamspaceMemberRole,
  setTeamspaceMemberExpiry,
  updateTeamspace,
  listOrgTeamspaces,
  getTeamspacePendingInvites,
  cancelTeamspaceInvite,
} from "@/lib/actions/workspace";
import { AccessExpiryMenu } from "./access-expiry-menu";
import { IconPicker } from "./icon-picker";
import { RenderStoredIcon } from "./render-stored-icon";
import { broadcastWorkspaceTreeChanged } from "@/lib/workspace/tree-broadcast";

interface Member {
  person_id: string;
  name: string;
  email: string;
  avatar_url: string | null;
  role: "owner" | "member";
  org_role: string;
  expires_at: string | null;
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

// Notion-style teamspace settings: General / Members / Security tabs. Self-
// loads the teamspace (name, visibility) + its members. Shared by the sidebar
// dialog and the settings page.
export function TeamspaceSettingsPanel({
  teamspaceId,
  teamspaceName,
}: {
  teamspaceId: string;
  teamspaceName: string;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [people, setPeople] = useState<OrgPerson[]>([]);
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [name, setName] = useState(teamspaceName);
  const [icon, setIcon] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<string>("public");
  const [loading, setLoading] = useState(true);
  const [pending, startTransition] = useTransition();
  const [savingName, setSavingName] = useState(false);
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState("");
  const [inviting, setInviting] = useState(false);

  const reloadMembers = async () => {
    try {
      setMembers(await getTeamspaceMembers(teamspaceId));
    } catch (err) {
      console.error("[TeamspaceSettings] members reload failed", err);
    }
  };
  const reloadInvites = async () => {
    try {
      setInvites(await getTeamspacePendingInvites(teamspaceId));
    } catch (err) {
      console.error("[TeamspaceSettings] invites reload failed", err);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const list = await listOrgTeamspaces();
        const ts = list.find((t) => t.id === teamspaceId);
        if (!cancelled && ts) {
          setName(ts.name);
          setIcon(ts.icon ?? null);
          setVisibility(ts.visibility);
        }
        const m = await getTeamspaceMembers(teamspaceId);
        if (!cancelled) setMembers(m);
        const org = await getWorkspaceOrgPeople();
        if (!cancelled) setPeople(org);
        const pendingInvites = await getTeamspacePendingInvites(teamspaceId);
        if (!cancelled) setInvites(pendingInvites);
      } catch (err) {
        console.error("[TeamspaceSettings] load failed", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [teamspaceId]);

  const nameDirty = name.trim() !== teamspaceName && name.trim().length > 0;
  const handleRename = async () => {
    if (!nameDirty || savingName) return;
    setSavingName(true);
    try {
      const ok = await updateTeamspace(teamspaceId, { name: name.trim() });
      toast[ok ? "success" : "error"](
        ok ? "Teamspace renamed" : "Couldn't rename.",
      );
    } finally {
      setSavingName(false);
    }
  };

  // Icon (and its color / filled-vs-outline) is saved immediately on pick —
  // there's no Save button for it. Optimistically updates local state + the
  // sidebar tree so the new glyph shows everywhere without a refresh.
  const handleIconChange = (next: string | null) => {
    const prev = icon;
    setIcon(next);
    startTransition(async () => {
      const ok = await updateTeamspace(teamspaceId, { icon: next });
      if (ok) {
        broadcastWorkspaceTreeChanged();
      } else {
        setIcon(prev);
        toast.error("Couldn't update the icon.");
      }
    });
  };

  const setVis = (next: "public" | "members") => {
    if (next === visibility) return;
    const prev = visibility;
    setVisibility(next);
    startTransition(async () => {
      const ok = await updateTeamspace(teamspaceId, { visibility: next });
      if (!ok) {
        setVisibility(prev);
        toast.error("Couldn't change visibility.");
      } else {
        toast.success(next === "public" ? "Now public" : "Now invite-only");
      }
    });
  };

  const memberIds = new Set(members.map((m) => m.person_id));
  const candidates = people.filter(
    (p) =>
      !memberIds.has(p.id) &&
      (search.trim() === "" ||
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        (p.email ?? "").toLowerCase().includes(search.toLowerCase())),
  );
  const filteredMembers = members.filter(
    (m) =>
      search.trim() === "" ||
      m.name.toLowerCase().includes(search.toLowerCase()) ||
      m.email.toLowerCase().includes(search.toLowerCase()),
  );

  const handleAdd = (p: OrgPerson) => {
    startTransition(async () => {
      const ok = await addTeamspaceMember(teamspaceId, p.id);
      if (ok) {
        setAdding(false);
        setSearch("");
        await reloadMembers();
      }
    });
  };
  const handleInviteByEmail = async () => {
    const value = email.trim();
    if (!value || inviting) return;
    // Client-side format check for instant feedback (the server re-validates).
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRe.test(value)) {
      toast.error("Please enter a valid email address.");
      return;
    }
    setInviting(true);
    try {
      const res = await inviteTeamspaceMemberByEmail(teamspaceId, value);
      if (res.status === "added") {
        toast.success(`Added ${value}`);
        setEmail("");
        await reloadMembers();
      } else if (res.status === "invited") {
        toast.success(`Invite sent to ${value}`);
        setEmail("");
        await reloadInvites();
      } else {
        toast.error(res.message ?? "Couldn't invite this person.");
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
  const handleRole = (personId: string, role: "owner" | "member") => {
    startTransition(async () => {
      const ok = await setTeamspaceMemberRole(teamspaceId, personId, role);
      if (ok) {
        setMembers((prev) =>
          prev.map((m) => (m.person_id === personId ? { ...m, role } : m)),
        );
      } else {
        toast.error("Couldn't change role.");
      }
    });
  };
  const handleExpiry = (personId: string, iso: string | null) => {
    startTransition(async () => {
      const ok = await setTeamspaceMemberExpiry(teamspaceId, personId, iso);
      if (ok) {
        setMembers((prev) =>
          prev.map((m) =>
            m.person_id === personId ? { ...m, expires_at: iso } : m,
          ),
        );
        toast.success(iso ? "Access expiry set" : "Set to permanent");
      } else {
        toast.error("Couldn't update access.");
      }
    });
  };

  return (
    <Tabs defaultValue="members" className="w-full">
      <TabsList>
        <TabsTrigger value="general">General</TabsTrigger>
        <TabsTrigger value="members">
          Members{members.length ? ` (${members.length})` : ""}
        </TabsTrigger>
        <TabsTrigger value="security">Security</TabsTrigger>
      </TabsList>

      {/* ── General ── */}
      <TabsContent value="general" className="mt-4 space-y-3">
        <label className="block text-xs font-medium text-muted-foreground">
          Icon
        </label>
        <div className="flex items-center gap-2">
          <IconPicker
            value={icon}
            onChange={handleIconChange}
            trigger={
              <button
                type="button"
                disabled={loading || pending}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-input bg-background transition-colors hover:bg-muted/60 disabled:opacity-60"
                title="Change icon"
              >
                {icon ? (
                  <RenderStoredIcon value={icon} size={18} />
                ) : (
                  <span className="text-xs text-muted-foreground/60">+</span>
                )}
              </button>
            }
          />
          <span className="text-xs text-muted-foreground">
            Pick an icon, its color, and filled or outline.
          </span>
        </div>

        <label className="block text-xs font-medium text-muted-foreground">
          Name
        </label>
        <div className="flex items-center gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleRename();
              }
            }}
            disabled={savingName}
            className="h-9"
          />
          <Button onClick={handleRename} disabled={!nameDirty || savingName} size="sm">
            Save
          </Button>
        </div>
      </TabsContent>

      {/* ── Members ── */}
      <TabsContent value="members" className="mt-4 space-y-3">
        {/* Public teamspaces have no explicit member list — everyone in the
            workspace already sees them, so member management is hidden here.
            People are brought in via the workspace-level invite instead. */}
        {visibility === "public" && (
          <div className="flex items-start gap-2 rounded-2xl border-2 border-dashed p-3 text-xs text-muted-foreground">
            <Globe className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              This teamspace is <strong>public</strong> — everyone in the
              workspace can already see it, so there's no separate member list.
              To add or remove people, invite them to the workspace from
              Workspace settings.
            </span>
          </div>
        )}

        {visibility !== "public" && (
          <>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search members"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 pl-8"
            />
          </div>
          <Button size="sm" onClick={() => setAdding((a) => !a)}>
            <UserPlus className="mr-1.5 h-4 w-4" /> Add members
          </Button>
        </div>

        {/* Add-members picker (org people not already in the teamspace) +
            invite-by-email for people who aren't in the org yet. */}
        {adding && (
          <div className="rounded-md border p-1">
            {candidates.length === 0 ? (
              <div className="px-2 py-1.5 text-xs text-muted-foreground">
                No other org members to add — invite by email below.
              </div>
            ) : (
              <div className="max-h-44 overflow-y-auto">
                {candidates.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleAdd(p)}
                    disabled={pending}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
                  >
                    <Avatar className="h-6 w-6">
                      {p.avatar_url && <AvatarImage src={p.avatar_url} />}
                      <AvatarFallback>{(p.name || "?")[0]}</AvatarFallback>
                    </Avatar>
                    <span className="flex-1 truncate">{p.name}</span>
                    <UserPlus className="h-3.5 w-3.5 text-muted-foreground" />
                  </button>
                ))}
              </div>
            )}
            {/* Invite by email — works even when there are no existing org people. */}
            <div className="mt-1 border-t pt-2">
              <div className="mb-1 px-1 text-xs text-muted-foreground">
                Invite by email
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleInviteByEmail();
                  }}
                  className="h-8 flex-1"
                />
                <Button
                  size="sm"
                  onClick={handleInviteByEmail}
                  disabled={inviting || !email.trim()}
                >
                  {inviting ? "Inviting…" : "Invite"}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Pending email invites — people who haven't signed in yet. */}
        {invites.length > 0 && (
          <div className="space-y-1 border-t pt-3">
            <div className="mb-1 text-xs text-muted-foreground">
              Pending invites
            </div>
            {invites.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center gap-3 rounded px-1 py-1.5 hover:bg-muted/50"
              >
                <Avatar className="h-8 w-8">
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

        {loading && (
          <div className="py-2 text-xs text-muted-foreground">Loading…</div>
        )}

        {!loading && members.length === 0 && (
          <div className="py-2 text-xs text-muted-foreground">
            No explicit members yet.
          </div>
        )}

        <div className="divide-y">
          {filteredMembers.map((m) => (
            <div key={m.person_id} className="flex items-center gap-3 py-2">
              <Avatar className="h-8 w-8">
                {m.avatar_url && <AvatarImage src={m.avatar_url} />}
                <AvatarFallback>{(m.name || "?")[0]}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-medium">{m.name}</span>
                  {m.org_role === "org_owner" && (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      Workspace owner
                    </span>
                  )}
                </div>
                {m.email && (
                  <div className="truncate text-xs text-muted-foreground">
                    {m.email}
                  </div>
                )}
              </div>
              {/* Time-limited access */}
              <AccessExpiryMenu
                expiresAt={m.expires_at}
                disabled={pending}
                onChange={(iso) => handleExpiry(m.person_id, iso)}
              />
              {/* Role dropdown: owner / member / remove */}
              <DropdownMenu>
                <DropdownMenuTrigger
                  disabled={pending}
                  className="flex items-center gap-1 rounded px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {m.role === "owner" ? "Teamspace owner" : "Teamspace member"}
                  <ChevronDown className="h-3.5 w-3.5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem onClick={() => handleRole(m.person_id, "owner")}>
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        m.role === "owner" ? "opacity-100" : "opacity-0",
                      )}
                    />
                    Teamspace owner
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => handleRole(m.person_id, "member")}>
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        m.role === "member" ? "opacity-100" : "opacity-0",
                      )}
                    />
                    Teamspace member
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive"
                    onClick={() => handleRemove(m.person_id)}
                  >
                    Remove from teamspace
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ))}
        </div>
          </>
        )}
      </TabsContent>

      {/* ── Security ── */}
      <TabsContent value="security" className="mt-4 space-y-3">
        <div className="text-xs font-medium text-muted-foreground">
          Who can see this teamspace
        </div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setVis("public")}
            disabled={pending}
            className={cn(
              "flex items-center gap-3 rounded-md border p-3 text-left",
              visibility === "public" ? "border-primary bg-primary/5" : "hover:bg-muted/50",
            )}
          >
            <Globe className="h-5 w-5 text-muted-foreground" />
            <div className="flex-1">
              <div className="text-sm font-medium">Public</div>
              <div className="text-xs text-muted-foreground">
                Everyone in the workspace can see it.
              </div>
            </div>
            {visibility === "public" && <Check className="h-4 w-4 text-primary" />}
          </button>
          <button
            type="button"
            onClick={() => setVis("members")}
            disabled={pending}
            className={cn(
              "flex items-center gap-3 rounded-md border p-3 text-left",
              visibility === "members" ? "border-primary bg-primary/5" : "hover:bg-muted/50",
            )}
          >
            <Lock className="h-5 w-5 text-muted-foreground" />
            <div className="flex-1">
              <div className="text-sm font-medium">Invite-only</div>
              <div className="text-xs text-muted-foreground">
                Only members added on the Members tab can see it.
              </div>
            </div>
            {visibility === "members" && <Check className="h-4 w-4 text-primary" />}
          </button>
        </div>
      </TabsContent>
    </Tabs>
  );
}
