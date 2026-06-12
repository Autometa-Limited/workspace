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
import { KpiWithRelations, formatKpiValue } from "@/lib/types/kpis";
import { createMeasurement } from "@/lib/actions/kpis";

interface RecordMeasurementDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kpi: KpiWithRelations | null;
}

export function RecordMeasurementDialog({
  open,
  onOpenChange,
  kpi,
}: RecordMeasurementDialogProps) {
  const [date, setDate] = useState("");
  const [value, setValue] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset form when dialog opens
  useEffect(() => {
    if (open) {
      // Default to today
      setDate(new Date().toISOString().split("T")[0]);
      setValue("");
      setNotes("");
      setError(null);
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!kpi) return;

    if (!date) {
      setError("Date is required");
      return;
    }

    const numValue = parseFloat(value);
    if (isNaN(numValue)) {
      setError("Value must be a valid number");
      return;
    }

    setLoading(true);
    setError(null);

    const result = await createMeasurement({
      kpi_id: kpi.id,
      date,
      value: numValue,
      notes: notes.trim() || undefined,
    });

    setLoading(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    onOpenChange(false);
  };

  if (!kpi) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Record Measurement</DialogTitle>
        </DialogHeader>

        <div className="mb-4 p-3 bg-muted rounded-lg">
          <p className="font-medium">{kpi.name}</p>
          <p className="text-sm text-muted-foreground">
            Target: {formatKpiValue(kpi.target_value, kpi.unit)}
          </p>
          {kpi.latest_measurement && (
            <p className="text-sm text-muted-foreground">
              Last value: {formatKpiValue(kpi.latest_measurement.value, kpi.unit)} (
              {new Date(kpi.latest_measurement.date).toLocaleDateString()})
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Date */}
          <div className="space-y-2">
            <Label htmlFor="date">Date *</Label>
            <Input
              id="date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          {/* Value */}
          <div className="space-y-2">
            <Label htmlFor="value">
              Value * {kpi.unit && <span className="text-muted-foreground">({kpi.unit})</span>}
            </Label>
            <Input
              id="value"
              type="number"
              step="any"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={`e.g., ${kpi.target_value}`}
            />
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label htmlFor="notes">Notes (optional)</Label>
            <Textarea
              id="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any context about this measurement"
              rows={2}
            />
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Saving..." : "Record"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
