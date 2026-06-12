// Helper to calculate period progress based on dates
export function calculatePeriodProgress(
  startDate: string | null,
  endDate: string | null
): number {
  if (!startDate || !endDate) return 0;

  const start = new Date(startDate).getTime();
  const end = new Date(endDate).getTime();
  const now = Date.now();

  if (now < start) return 0;
  if (now > end) return 100;

  const total = end - start;
  const elapsed = now - start;
  return Math.round((elapsed / total) * 100);
}

// Helper to get period status label
export function getPeriodStatusLabel(
  status: string,
  startDate: string | null,
  endDate: string | null
): string {
  if (!startDate || !endDate) {
    return status === "active" ? "Ongoing" : status;
  }

  const now = new Date();
  const start = new Date(startDate);
  const end = new Date(endDate);

  if (now < start) return "Upcoming";
  if (now > end) return "Completed";
  return "Active";
}
