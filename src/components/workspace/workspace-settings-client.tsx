"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Pencil, Users, Trash2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import { toast } from "sonner";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";
import { renameWorkspace, deleteWorkspace } from "@/lib/actions/organizations";
import { WorkspaceMembersPanel } from "./workspace-members-panel";
import { SettingsTeamspacesSection } from "./settings-teamspaces-section";

interface Props {
  orgId: string;
  orgName: string;
  userName: string;
  userEmail: string;
  avatarUrl: string | null;
  isOwner: boolean;
  workspaceCount: number;
  teamspaces: { id: string; name: string; visibility: string }[];
}

export function WorkspaceSettingsClient({
  orgId,
  orgName,
  userName,
  userEmail,
  avatarUrl,
  isOwner,
  workspaceCount,
  teamspaces,
}: Props) {
  const router = useRouter();

  // Rename
  const [name, setName] = useState(orgName);
  const [savingName, setSavingName] = useState(false);
  const nameDirty = name.trim() !== orgName && name.trim().length > 0;

  const handleRename = async () => {
    if (!nameDirty || savingName) return;
    setSavingName(true);
    try {
      const res = await renameWorkspace(orgId, name.trim());
      if (res.ok) {
        toast.success("Workspace renamed");
        router.refresh();
      } else {
        toast.error(res.error ?? "Couldn't rename the workspace.");
      }
    } finally {
      setSavingName(false);
    }
  };

  // Delete (type-to-confirm)
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const canDelete = confirmText.trim() === orgName.trim() && orgName.length > 0;

  const handleDelete = async () => {
    if (!canDelete || deleting) return;
    setDeleting(true);
    try {
      const res = await deleteWorkspace(orgId);
      if (res.ok) {
        toast.success("Workspace deleted");
        router.push("/workspace");
        router.refresh();
      } else {
        toast.error(res.error ?? "Couldn't delete the workspace.");
        setDeleting(false);
      }
    } catch {
      setDeleting(false);
    }
  };

  const wsInitial = (orgName || "W").trim().charAt(0).toUpperCase();
  const userInitial = (userName || userEmail || "?")
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <div className="mx-auto max-w-2xl px-6 py-8">
      <Link
        href="/workspace"
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to workspace
      </Link>

      {/* Header — workspace icon + name (matches teamspace settings header). */}
      <div className="mb-6 flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-lg font-semibold text-primary">
          {wsInitial}
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold">{orgName}</h1>
          <p className="text-xs text-muted-foreground">Workspace settings</p>
        </div>
      </div>

      <Tabs defaultValue="members">
        <TabsList>
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
        </TabsList>

        {/* ── General: account + workspace name ── */}
        <TabsContent value="general" className="mt-4 space-y-6">
          <div>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Account
            </h2>
            <div className="flex items-center gap-3 rounded-lg border p-4">
              <Avatar className="h-11 w-11">
                {avatarUrl && <AvatarImage src={avatarUrl} />}
                <AvatarFallback className="text-base">
                  {userInitial}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">
                  {userName || "—"}
                </div>
                <div className="truncate text-sm text-muted-foreground">
                  {userEmail || "Not signed in"}
                </div>
              </div>
            </div>
          </div>

          <div>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Workspace name
            </h2>
            {isOwner ? (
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
                  className="h-9"
                  disabled={savingName}
                />
                <Button
                  onClick={handleRename}
                  disabled={!nameDirty || savingName}
                  size="sm"
                >
                  <Pencil className="mr-1.5 h-3.5 w-3.5" /> Save
                </Button>
              </div>
            ) : (
              <div className="text-sm">{orgName}</div>
            )}
          </div>
        </TabsContent>

        {/* ── Members: workspace members + teamspaces ── */}
        <TabsContent value="members" className="mt-4 space-y-6">
          <div>
            <h2 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Users className="h-3.5 w-3.5" /> Workspace members
            </h2>
            <div className="rounded-lg border p-4">
              <WorkspaceMembersPanel canManage={isOwner} />
            </div>
          </div>
          <div>
            <h2 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Users className="h-3.5 w-3.5" /> Teamspaces
            </h2>
            <SettingsTeamspacesSection teamspaces={teamspaces} />
          </div>
        </TabsContent>

        {/* ── Security: danger zone ── */}
        <TabsContent value="security" className="mt-4">
          {isOwner ? (
            <div className="space-y-3 rounded-lg border border-destructive/40 p-4">
              <div className="flex items-center gap-1.5 text-sm font-medium text-destructive">
                <AlertTriangle className="h-4 w-4" /> Delete this workspace
              </div>
              <p className="text-sm text-muted-foreground">
                Permanently deletes <strong>{orgName}</strong> and all its
                pages, databases, and members. This cannot be undone.
                {workspaceCount <= 1 &&
                  " A fresh personal workspace will be created for you afterwards."}
              </p>
              <div>
                <label className="mb-1.5 block text-xs text-muted-foreground">
                  Type <strong>{orgName}</strong> to confirm
                </label>
                <Input
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder={orgName}
                  className="h-9 max-w-xs"
                  disabled={deleting}
                />
              </div>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleDelete}
                disabled={!canDelete || deleting}
              >
                <Trash2 className="mr-1.5 h-4 w-4" />
                {deleting ? "Deleting…" : "Delete workspace"}
              </Button>
            </div>
          ) : (
            <div className="rounded-lg border p-4 text-sm text-muted-foreground">
              Only the workspace owner can change security settings.
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
