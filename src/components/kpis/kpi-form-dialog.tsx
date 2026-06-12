"use client";

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  KpiWithRelations,
  KpiFrequency,
  KpiDirection,
  KpiSource,
  KPI_FREQUENCY_CONFIG,
  KPI_DIRECTION_CONFIG,
  KPI_SOURCE_CONFIG,
} from "@/lib/types/kpis";
import { createKpi, updateKpi } from "@/lib/actions/kpis";
import { useOrgConfig } from "@/contexts/org-config-context";

const NO_TEAM = "__none__";
const NO_OWNER = "__none__";

interface KpiFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kpi?: KpiWithRelations | null;
  teams: { id: string; name: string }[];
  people: { id: string; name: string }[];
}

export function KpiFormDialog({
  open,
  onOpenChange,
  kpi,
  teams,
  people,
}: KpiFormDialogProps) {
  const { singular } = useOrgConfig();
  const K = singular("KPIs");
  const isEditing = !!kpi;

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [teamId, setTeamId] = useState<string>(NO_TEAM);
  const [ownerId, setOwnerId] = useState<string>(NO_OWNER);
  const [targetValue, setTargetValue] = useState("");
  const [unit, setUnit] = useState("");
  const [frequency, setFrequency] = useState<KpiFrequency>("weekly");
  const [direction, setDirection] = useState<KpiDirection>("higher_is_better");
  const [source, setSource] = useState<KpiSource>("manual");
  const [isActive, setIsActive] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset form when dialog opens/closes or kpi changes
  useEffect(() => {
    if (open) {
      if (kpi) {
        setName(kpi.name);
        setDescription(kpi.description || "");
        setTeamId(kpi.team_id || NO_TEAM);
        setOwnerId(kpi.owner_id || NO_OWNER);
        setTargetValue(kpi.target_value.toString());
        setUnit(kpi.unit || "");
        setFrequency(kpi.frequency);
        setDirection(kpi.direction);
        setSource(kpi.source);
        setIsActive(kpi.is_active);
      } else {
        setName("");
        setDescription("");
        setTeamId(NO_TEAM);
        setOwnerId(NO_OWNER);
        setTargetValue("");
        setUnit("");
        setFrequency("weekly");
        setDirection("higher_is_better");
        setSource("manual");
        setIsActive(true);
      }
      setError(null);
    }
  }, [open, kpi]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      setError("Name is required");
      return;
    }

    const target = parseFloat(targetValue);
    if (isNaN(target)) {
      setError("Target value must be a valid number");
      return;
    }

    setLoading(true);
    setError(null);

    const input = {
      name: name.trim(),
      description: description.trim() || undefined,
      team_id: teamId === NO_TEAM ? undefined : teamId,
      owner_id: ownerId === NO_OWNER ? undefined : ownerId,
      target_value: target,
      unit: unit.trim() || undefined,
      frequency,
      direction,
      source,
    };

    let result;
    if (isEditing && kpi) {
      result = await updateKpi(kpi.id, { ...input, is_active: isActive });
    } else {
      result = await createKpi(input);
    }

    setLoading(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEditing ? `Edit ${K}` : `Create ${K}`}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Name */}
          <div className="space-y-2">
            <Label htmlFor="name">Name *</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Monthly Revenue"
            />
          </div>

          {/* Description */}
          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={`What does this ${K} measure?`}
              rows={2}
            />
          </div>

          {/* Target Value and Unit */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="target">Target Value *</Label>
              <Input
                id="target"
                type="number"
                step="any"
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
                placeholder="e.g., 50000"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="unit">Unit</Label>
              <Input
                id="unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="e.g., $, %, users"
              />
            </div>
          </div>

          {/* Frequency and Direction */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Frequency</Label>
              <Select value={frequency} onValueChange={(v) => setFrequency(v as KpiFrequency)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(KPI_FREQUENCY_CONFIG).map(([key, config]) => (
                    <SelectItem key={key} value={key}>
                      {config.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Direction</Label>
              <Select value={direction} onValueChange={(v) => setDirection(v as KpiDirection)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(KPI_DIRECTION_CONFIG).map(([key, config]) => (
                    <SelectItem key={key} value={key}>
                      {config.icon} {config.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Source */}
          <div className="space-y-2">
            <Label>Data Source</Label>
            <Select value={source} onValueChange={(v) => setSource(v as KpiSource)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(KPI_SOURCE_CONFIG).map(([key, config]) => (
                  <SelectItem key={key} value={key}>
                    {config.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Team and Owner */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Team</Label>
              <Select value={teamId} onValueChange={setTeamId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select team" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_TEAM}>None</SelectItem>
                  {teams.map((team) => (
                    <SelectItem key={team.id} value={team.id}>
                      {team.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Owner</Label>
              <Select value={ownerId} onValueChange={setOwnerId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select owner" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_OWNER}>None</SelectItem>
                  {people.map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {person.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Active toggle (only for editing) */}
          {isEditing && (
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="isActive"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300"
              />
              <Label htmlFor="isActive" className="text-sm font-normal">
                Active
              </Label>
            </div>
          )}

          {error && <p className="text-sm text-red-500">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Saving..." : isEditing ? "Save Changes" : `Create ${K}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
