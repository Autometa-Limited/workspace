"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, ChevronsUpDown, Plus, Pencil, Settings } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import {
  switchOrganization,
  createWorkspace,
  renameWorkspace,
} from "@/lib/actions/organizations";

interface WorkspaceLite {
  id: string;
  name: string;
  slug: string;
}

interface Props {
  organizations: WorkspaceLite[];
  currentOrgId: string;
  // Whether the signed-in user owns the CURRENT workspace (rename is owner-only).
  canRenameCurrent: boolean;
}

export function WorkspaceSwitcher({
  organizations,
  currentOrgId,
  canRenameCurrent,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [createOpen, setCreateOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const current =
    organizations.find((o) => o.id === currentOrgId) ?? organizations[0];
  const currentName = current?.name ?? "Workspace";

  const handleSwitch = (orgId: string) => {
    if (orgId === currentOrgId) return;
    startTransition(async () => {
      const res = await switchOrganization(orgId);
      if (res.success) {
        // Land on the workspace home of the now-active org and re-fetch the tree.
        router.push("/workspace");
        router.refresh();
      } else {
        toast.error(res.error ?? "Couldn't switch workspace.");
      }
    });
  };

  const handleCreate = async () => {
    const value = name.trim();
    if (!value || busy) return;
    setBusy(true);
    try {
      const res = await createWorkspace(value);
      if (res.ok) {
        toast.success(`Created "${value}"`);
        setCreateOpen(false);
        setName("");
        router.push("/workspace");
        router.refresh();
      } else {
        toast.error(res.error ?? "Couldn't create the workspace.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRename = async () => {
    const value = name.trim();
    if (!value || busy || !current) return;
    setBusy(true);
    try {
      const res = await renameWorkspace(current.id, value);
      if (res.ok) {
        toast.success("Workspace renamed");
        setRenameOpen(false);
        router.refresh();
      } else {
        toast.error(res.error ?? "Couldn't rename the workspace.");
      }
    } finally {
      setBusy(false);
    }
  };

  const initial = (currentName.trim().charAt(0) || "W").toUpperCase();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          data-tour="workspace-menu"
          className="flex min-w-0 items-center gap-2 rounded px-1 py-0.5 font-semibold hover:bg-muted"
        >
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-foreground text-[11px] font-medium text-background">
            {initial}
          </span>
          <span className="min-w-0 truncate" title={currentName}>
            {currentName}
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <div className="px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground/70">
            Workspaces
          </div>
          {organizations.map((o) => (
            <DropdownMenuItem
              key={o.id}
              onClick={() => handleSwitch(o.id)}
              disabled={pending}
              className="gap-2"
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-muted text-[11px] font-medium">
                {(o.name.trim().charAt(0) || "W").toUpperCase()}
              </span>
              <span className="min-w-0 flex-1 truncate">{o.name}</span>
              {o.id === currentOrgId && (
                <Check className="h-4 w-4 shrink-0 text-muted-foreground" />
              )}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          {canRenameCurrent && (
            <DropdownMenuItem
              onClick={() => {
                setName(currentName);
                setRenameOpen(true);
              }}
            >
              <Pencil className="mr-2 h-4 w-4" /> Rename workspace
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onClick={() => {
              setName("");
              setCreateOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" /> New workspace
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/workspace/settings">
              <Settings className="mr-2 h-4 w-4" /> Settings
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Create workspace */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>New workspace</DialogTitle>
            <DialogDescription>
              Create a fresh workspace. You'll be its owner and switched into it.
            </DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            placeholder="Workspace name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleCreate();
              }
            }}
            disabled={busy}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCreateOpen(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={busy || !name.trim()}>
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename workspace */}
      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Rename workspace</DialogTitle>
            <DialogDescription>
              Change the workspace's display name. Its URL stays the same.
            </DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            placeholder="Workspace name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleRename();
              }
            }}
            disabled={busy}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRenameOpen(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button onClick={handleRename} disabled={busy || !name.trim()}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
