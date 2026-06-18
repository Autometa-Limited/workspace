"use client";

import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getWorkspaceOrgPeople } from "@/lib/actions/workspace";
import { IconPicker } from "./icon-picker";
import { RenderStoredIcon } from "./render-stored-icon";

// Only the visibility modes a user picks at create time. 'team' mode is
// intentionally not offered here — it needs an OKR team_id which this flow
// doesn't collect, and createTeamspace rejects 'team' without one.
type CreateVisibility = "public" | "private" | "members";

const VISIBILITY_LABELS: Record<CreateVisibility, string> = {
  public: "Public (all workspace members)",
  private: "Private (only me)",
  members: "Members (pick people)",
};

interface OrgPerson {
  id: string;
  name: string;
  email: string | null;
  avatar_url: string | null;
}

// Themed in-app dialog for creating a new teamspace. Replaces the native
// window.prompt(), which broke out of the workspace theme and felt off-brand.
// Collects a name, a visibility mode, and (for 'members' mode) the people to
// seed into the teamspace.
interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: {
    name: string;
    icon: string | null;
    visibility: CreateVisibility;
    memberIds: string[];
  }) => void;
}

export function CreateTeamspaceDialog({ open, onOpenChange, onSubmit }: Props) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<CreateVisibility>("public");
  const [people, setPeople] = useState<OrgPerson[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Reset all state when the dialog closes so a re-open starts clean.
  useEffect(() => {
    if (!open) {
      setName("");
      setIcon(null);
      setVisibility("public");
      setSelectedIds(new Set());
    }
  }, [open]);

  // Lazily load org people the first time the picker is needed.
  useEffect(() => {
    if (!open || visibility !== "members" || people.length > 0 || peopleLoading)
      return;
    setPeopleLoading(true);
    (async () => {
      try {
        const list = await getWorkspaceOrgPeople();
        setPeople(list);
      } catch (err) {
        console.error("[CreateTeamspaceDialog] failed to load people", err);
      } finally {
        setPeopleLoading(false);
      }
    })();
  }, [open, visibility, people.length, peopleLoading]);

  const toggleMember = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onSubmit({
      name: trimmed,
      icon,
      visibility,
      memberIds:
        visibility === "members" ? Array.from(selectedIds) : [],
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-4 w-4" />
            New teamspace
          </DialogTitle>
          <DialogDescription>
            Teamspaces group pages for a team. Name it and choose who can see
            it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Icon + name row. The icon button opens the full picker (emoji /
              Phosphor icons with a color + filled/outline choice). Falls back
              to a Users glyph when nothing is picked yet. */}
          <div className="flex items-center gap-2">
            <IconPicker
              value={icon}
              onChange={setIcon}
              trigger={
                <button
                  type="button"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-input bg-background transition-colors hover:bg-muted/60"
                  title="Pick an icon"
                >
                  {icon ? (
                    <RenderStoredIcon value={icon} size={18} />
                  ) : (
                    <Users className="h-4 w-4 text-muted-foreground" />
                  )}
                </button>
              }
            />
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Engineering"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  submit();
                }
              }}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">
              Visibility
            </label>
            <Select
              value={visibility}
              onValueChange={(v) => setVisibility(v as CreateVisibility)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["public", "private", "members"] as const).map((v) => (
                  <SelectItem key={v} value={v}>
                    {VISIBILITY_LABELS[v]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {visibility === "members" && (
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">
                Members
              </label>
              <p className="text-xs text-muted-foreground">
                You'll be added automatically. Pick anyone else who should have
                access.
              </p>
              <div className="border rounded-md max-h-56 overflow-y-auto">
                {peopleLoading && (
                  <div className="text-xs text-muted-foreground px-2 py-3">
                    Loading people…
                  </div>
                )}
                {!peopleLoading && people.length === 0 && (
                  <div className="text-xs text-muted-foreground px-2 py-3">
                    No other people in this workspace yet.
                  </div>
                )}
                {!peopleLoading &&
                  people.map((p) => {
                    const checked = selectedIds.has(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleMember(p.id)}
                        className="w-full flex items-center gap-2 px-2 py-1.5 hover:bg-muted text-sm text-left"
                      >
                        <Checkbox
                          checked={checked}
                          tabIndex={-1}
                          className="pointer-events-none"
                        />
                        <Avatar className="h-6 w-6">
                          {p.avatar_url && <AvatarImage src={p.avatar_url} />}
                          <AvatarFallback>
                            {(p.name || "?")[0]}
                          </AvatarFallback>
                        </Avatar>
                        <span className="flex-1 min-w-0 truncate">
                          {p.name}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!name.trim()}>
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
