"use client";

import { useState, useTransition } from "react";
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
import { toast } from "sonner";
import { createCompanyOKR, createTeamOKR } from "@/lib/actions/okrs";
import { useOrgConfig } from "@/contexts/org-config-context";

interface CreateOKRDialogProps {
  type: "company" | "team";
  people: { id: string; name: string }[];
  teams: { id: string; name: string }[];
  companyOKRs?: { id: string; objective: string }[];
  periods?: { id: string; name: string }[];
}

export function CreateOKRDialog({
  type,
  people,
  teams,
  companyOKRs = [],
  periods = [],
}: CreateOKRDialogProps) {
  const { singular, field } = useOrgConfig();
  const O = singular("OKRs"); // "OKR" or org alias

  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [objective, setObjective] = useState("");
  const [description, setDescription] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [parentOkrId, setParentOkrId] = useState("");
  const [periodId, setPeriodId] = useState("");
  const [status, setStatus] = useState("draft");

  const resetForm = () => {
    setObjective("");
    setDescription("");
    setOwnerId("");
    setTeamId("");
    setParentOkrId("");
    setPeriodId("");
    setStatus("draft");
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objective.trim()) {
      setError("Objective is required");
      return;
    }
    if (type === "team" && !teamId) {
      setError("Team is required for team OKRs");
      return;
    }

    setError(null);

    startTransition(async () => {
      const result = type === "company"
        ? await createCompanyOKR({
            objective: objective.trim(),
            description: description.trim() || undefined,
            owner_id: ownerId || undefined,
            period_id: periodId || undefined,
            status,
          })
        : await createTeamOKR({
            objective: objective.trim(),
            description: description.trim() || undefined,
            team_id: teamId,
            owner_id: ownerId || undefined,
            period_id: periodId || undefined,
            parent_okr_id: parentOkrId || undefined,
            status,
          });

      if (!result.success) {
        setError(result.error);
        toast.error(`Failed to create ${O}`, { description: result.error });
        return;
      }

      toast.success(`${type === "company" ? "Company" : "Team"} ${O} created`);
      resetForm();
      setOpen(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) resetForm(); }}>
      <DialogTrigger asChild>
        <Button data-testid={`create-${type}-okr-trigger`}>
          <Plus className="h-4 w-4 mr-2" />
          {type === "company" ? `Company ${O}` : `Team ${O}`}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Create {type === "company" ? "Company" : "Team"} {O}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-sm font-medium">Objective *</label>
            <input
              type="text"
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="e.g., Scale revenue to $500K ARR"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
            />
          </div>

          <div>
            <label className="text-sm font-medium">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Additional context about this objective..."
              rows={3}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1 resize-none"
            />
          </div>

          {periods.length > 0 && (
            <div>
              <label className="text-sm font-medium">Period</label>
              <select
                value={periodId}
                onChange={(e) => setPeriodId(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
              >
                <option value="">No period</option>
                {periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {type === "team" && (
            <>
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

              <div>
                <label className="text-sm font-medium">Parent Company {O}</label>
                <select
                  value={parentOkrId}
                  onChange={(e) => setParentOkrId(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
                >
                  <option value="">None (standalone)</option>
                  {companyOKRs.map((okr) => (
                    <option key={okr.id} value={okr.id}>
                      {okr.objective}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium">
                {field("OKRs", "Owner", type === "team" ? teamId || null : null)}
              </label>
              <select
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
              >
                <option value="">
                  Select{" "}
                  {field(
                    "OKRs",
                    "Owner",
                    type === "team" ? teamId || null : null,
                  ).toLowerCase()}
                  ...
                </option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-sm font-medium">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
              >
                <option value="draft">Draft</option>
                <option value="active">Active</option>
              </select>
            </div>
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
            <Button type="submit" disabled={isPending} data-testid="create-okr-submit">
              {isPending ? "Creating..." : `Create ${O}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
