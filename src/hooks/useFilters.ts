"use client";

import { useState, useMemo, useCallback } from "react";

/**
 * Generic filter state type - all values are strings or null
 */
export type FilterState = Record<string, string | null>;

/**
 * Return type for the useFilters hook
 */
export interface UseFiltersReturn<T extends FilterState> {
  /** Current filter values */
  filters: T;
  /** Set a single filter value */
  setFilter: <K extends keyof T>(key: K, value: T[K]) => void;
  /** Clear all filters to their initial state */
  clearFilters: () => void;
  /** Whether any filter is active (non-null) */
  hasFilters: boolean;
  /** Reset a single filter to its initial value */
  resetFilter: <K extends keyof T>(key: K) => void;
}

/**
 * Hook for managing page filter state
 *
 * @example
 * ```tsx
 * const { filters, setFilter, clearFilters, hasFilters } = useFilters({
 *   status: null,
 *   assignee: null,
 *   team: null,
 * });
 *
 * // In JSX:
 * <Select
 *   value={filters.status || "all"}
 *   onValueChange={(v) => setFilter("status", v === "all" ? null : v)}
 * />
 * ```
 */
export function useFilters<T extends FilterState>(
  initialState: T
): UseFiltersReturn<T> {
  const [filters, setFilters] = useState<T>(initialState);

  const setFilter = useCallback(<K extends keyof T>(key: K, value: T[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }, []);

  const resetFilter = useCallback(<K extends keyof T>(key: K) => {
    setFilters((prev) => ({ ...prev, [key]: initialState[key] }));
  }, [initialState]);

  const clearFilters = useCallback(() => {
    setFilters(initialState);
  }, [initialState]);

  const hasFilters = useMemo(() => {
    return Object.values(filters).some((v) => v !== null);
  }, [filters]);

  return {
    filters,
    setFilter,
    clearFilters,
    hasFilters,
    resetFilter,
  };
}

/**
 * Hook for managing view mode state (list/cards, kanban/list, etc.)
 */
export function useViewMode<T extends string>(
  defaultView: T
): {
  view: T;
  setView: (view: T) => void;
  isView: (view: T) => boolean;
} {
  const [view, setView] = useState<T>(defaultView);

  const isView = useCallback((v: T) => view === v, [view]);

  return { view, setView, isView };
}

/**
 * Hook for filtering data with memoization
 */
export function useFilteredData<T, F extends FilterState>(
  items: T[],
  filters: F,
  filterFn: (item: T, filters: F) => boolean
): T[] {
  return useMemo(() => {
    return items.filter((item) => filterFn(item, filters));
  }, [items, filters, filterFn]);
}
