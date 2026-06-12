/**
 * Get summary of changes between old and new values
 */
export function getChangeSummary(
  oldValue: Record<string, unknown> | null,
  newValue: Record<string, unknown> | null
): { field: string; from: unknown; to: unknown }[] {
  if (!oldValue && !newValue) return [];

  if (!oldValue) {
    // INSERT - show key fields from new value
    return [];
  }

  if (!newValue) {
    // DELETE - no changes to show
    return [];
  }

  // UPDATE - find changed fields
  const changes: { field: string; from: unknown; to: unknown }[] = [];
  const skipFields = ["updated_at", "created_at"];

  for (const key of Object.keys(newValue)) {
    if (skipFields.includes(key)) continue;
    if (JSON.stringify(oldValue[key]) !== JSON.stringify(newValue[key])) {
      changes.push({
        field: key,
        from: oldValue[key],
        to: newValue[key],
      });
    }
  }

  return changes;
}
