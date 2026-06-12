"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Plus } from "lucide-react";
import { createRetro } from "@/lib/actions/retros";
import { useOrgConfig } from "@/contexts/org-config-context";

interface CreateRetroDialogProps {
  sprints: { id: string; name: string; number: number }[];
  teams: { id: string; name: string }[];
  orgSlug: string;
}

export function CreateRetroDialog({ sprints, teams, orgSlug }: CreateRetroDialogProps) {
  const { singular } = useOrgConfig();
  const S = singular("Sprints");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sprintId, setSprintId] = useState("");
  const [teamId, setTeamId] = useState("");

  const resetForm = () => {
    setSprintId("");
    setTeamId("");
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!sprintId) {
      setError(`Please select a ${S.toLowerCase()}`);
      return;
    }
    if (!teamId) {
      setError("Please select a team");
      return;
    }

    setLoading(true);
    setError(null);

    const result = await createRetro({
      sprint_id: sprintId,
      team_id: teamId,
    });

    setLoading(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    resetForm();
    setOpen(false);

    // Navigate to the new retro
    if (result.data) {
      router.push(`/org/${orgSlug}/retros/${result.data.id}`);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) resetForm();
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4 mr-2" />
          New Retro
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Start a Retrospective</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-sm font-medium">{S} *</label>
            <select
              value={sprintId}
              onChange={(e) => setSprintId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
            >
              <option value="">Select {S.toLowerCase()}...</option>
              {sprints.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name || `${S} ${s.number}`}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-sm font-medium">Team *</label>
            <select
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
            >
              <option value="">Select team...</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Creating..." : "Start Retro"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
