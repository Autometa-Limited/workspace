// KPI-related type definitions

export type KpiFrequency = 'daily' | 'weekly' | 'monthly' | 'quarterly';
export type KpiDirection = 'higher_is_better' | 'lower_is_better' | 'target_is_best';
export type KpiSource = 'manual' | 'calculated' | 'integration';

export interface Kpi {
  id: string;
  org_id: string;
  name: string;
  description: string | null;
  team_id: string | null;
  owner_id: string | null;
  target_value: number;
  unit: string | null;
  frequency: KpiFrequency;
  direction: KpiDirection;
  source: KpiSource;
  calculation_key: string | null;
  integration_type: string | null;
  integration_config: Record<string, unknown> | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface KpiMeasurement {
  id: string;
  kpi_id: string;
  date: string;
  value: number;
  notes: string | null;
  recorded_by: string | null;
  source: KpiSource | null;
  created_at: string;
}

export interface KpiWithRelations extends Kpi {
  team?: { id: string; name: string } | null;
  owner?: { id: string; name: string } | null;
  latest_measurement?: KpiMeasurement | null;
  measurements?: KpiMeasurement[];
}

// Extended measurement with recorder info
export interface KpiMeasurementWithRecorder extends KpiMeasurement {
  recorder?: { id: string; name: string } | null;
}

// Individual contribution for aggregated display
export interface KpiContribution {
  id: string;
  value: number;
  notes: string | null;
  recorded_by: string | null;
  recorder?: { id: string; name: string } | null;
  created_at: string;
}

// Aggregated measurements by date (for multi-contributor KPIs)
export interface KpiMeasurementAggregated {
  kpi_id: string;
  date: string;
  total_value: number;
  contributor_count: number;
  contributions: KpiContribution[];
}

// KPI with aggregated latest measurement
export interface KpiWithAggregatedMeasurement extends Kpi {
  team?: { id: string; name: string } | null;
  owner?: { id: string; name: string } | null;
  latest_aggregated?: KpiMeasurementAggregated | null;
}

export const KPI_FREQUENCY_CONFIG: Record<KpiFrequency, { label: string; shortLabel: string }> = {
  daily: { label: 'Daily', shortLabel: 'D' },
  weekly: { label: 'Weekly', shortLabel: 'W' },
  monthly: { label: 'Monthly', shortLabel: 'M' },
  quarterly: { label: 'Quarterly', shortLabel: 'Q' },
};

export const KPI_DIRECTION_CONFIG: Record<KpiDirection, { label: string; icon: string }> = {
  higher_is_better: { label: 'Higher is better', icon: '↑' },
  lower_is_better: { label: 'Lower is better', icon: '↓' },
  target_is_best: { label: 'Target is best', icon: '◎' },
};

export const KPI_SOURCE_CONFIG: Record<KpiSource, { label: string; color: string }> = {
  manual: {
    label: 'Manual',
    color: 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300',
  },
  calculated: {
    label: 'Calculated',
    color: 'bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300',
  },
  integration: {
    label: 'Integration',
    color: 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300',
  },
};

export function calculateKpiProgress(
  currentValue: number | null,
  targetValue: number,
  direction: KpiDirection
): number {
  if (currentValue === null) return 0;

  if (direction === 'higher_is_better') {
    return Math.min(100, Math.round((currentValue / targetValue) * 100));
  }

  if (direction === 'lower_is_better') {
    if (currentValue <= targetValue) return 100;
    // Inverse progress - being 2x over target = 0%
    return Math.max(0, Math.round((1 - (currentValue - targetValue) / targetValue) * 100));
  }

  // target_is_best - how close to target
  const diff = Math.abs(currentValue - targetValue);
  const maxDiff = targetValue * 0.5; // 50% deviation = 0%
  return Math.max(0, Math.round((1 - diff / maxDiff) * 100));
}

export function getKpiStatus(
  currentValue: number | null,
  targetValue: number,
  direction: KpiDirection
): 'on_track' | 'at_risk' | 'behind' | 'no_data' {
  if (currentValue === null) return 'no_data';

  const progress = calculateKpiProgress(currentValue, targetValue, direction);

  if (progress >= 90) return 'on_track';
  if (progress >= 60) return 'at_risk';
  return 'behind';
}

export function formatKpiValue(value: number | null, unit: string | null): string {
  if (value === null) return '—';

  const formatted = value.toLocaleString('en-US', {
    maximumFractionDigits: 2,
  });

  if (!unit) return formatted;

  // Handle common units
  if (unit === '%') return `${formatted}%`;
  if (unit === '$' || unit === 'USD') return `$${formatted}`;
  if (unit === '£' || unit === 'GBP') return `£${formatted}`;
  if (unit === '€' || unit === 'EUR') return `€${formatted}`;

  return `${formatted} ${unit}`;
}
