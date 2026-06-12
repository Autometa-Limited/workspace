// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useFilters, useViewMode, useFilteredData } from "../useFilters";

describe("useFilters", () => {
  it("returns the initial filter state", () => {
    const { result } = renderHook(() =>
      useFilters<{ status: string | null; team: string | null }>({
        status: null,
        team: null,
      }),
    );
    expect(result.current.filters).toEqual({ status: null, team: null });
    expect(result.current.hasFilters).toBe(false);
  });

  it("setFilter updates a single key", () => {
    const { result } = renderHook(() =>
      useFilters<{ status: string | null; team: string | null }>({
        status: null,
        team: null,
      }),
    );

    act(() => {
      result.current.setFilter("status", "active");
    });

    expect(result.current.filters).toEqual({ status: "active", team: null });
    expect(result.current.hasFilters).toBe(true);
  });

  it("hasFilters stays true as long as any value is non-null", () => {
    const { result } = renderHook(() =>
      useFilters<{ status: string | null; team: string | null }>({
        status: null,
        team: null,
      }),
    );

    act(() => {
      result.current.setFilter("status", "active");
      result.current.setFilter("team", "team-1");
    });
    expect(result.current.hasFilters).toBe(true);

    act(() => {
      result.current.setFilter("status", null);
    });
    expect(result.current.hasFilters).toBe(true);
  });

  it("clearFilters resets every field to its initial value", () => {
    const initial: { status: string | null; team: string | null } = {
      status: null,
      team: null,
    };
    const { result } = renderHook(() => useFilters(initial));

    act(() => {
      result.current.setFilter("status", "done");
      result.current.setFilter("team", "team-1");
    });
    expect(result.current.hasFilters).toBe(true);

    act(() => {
      result.current.clearFilters();
    });

    expect(result.current.filters).toEqual(initial);
    expect(result.current.hasFilters).toBe(false);
  });

  it("resetFilter only touches the given key", () => {
    const { result } = renderHook(() =>
      useFilters<{ status: string | null; team: string | null }>({
        status: null,
        team: "team-1",
      }),
    );

    act(() => {
      result.current.setFilter("status", "done");
      result.current.setFilter("team", "team-2");
    });

    act(() => {
      result.current.resetFilter("status");
    });

    expect(result.current.filters).toEqual({
      status: null,
      team: "team-2",
    });
  });
});

describe("useViewMode", () => {
  it("starts with the default view", () => {
    const { result } = renderHook(() => useViewMode<"list" | "board">("list"));
    expect(result.current.view).toBe("list");
    expect(result.current.isView("list")).toBe(true);
    expect(result.current.isView("board")).toBe(false);
  });

  it("setView switches the active view", () => {
    const { result } = renderHook(() => useViewMode<"list" | "board">("list"));

    act(() => {
      result.current.setView("board");
    });

    expect(result.current.view).toBe("board");
    expect(result.current.isView("board")).toBe(true);
    expect(result.current.isView("list")).toBe(false);
  });
});

describe("useFilteredData", () => {
  it("filters items via the provided predicate", () => {
    const items = [
      { id: 1, status: "done" },
      { id: 2, status: "todo" },
      { id: 3, status: "done" },
    ];
    const filters = { status: "done" };

    const { result } = renderHook(() =>
      useFilteredData(
        items,
        filters,
        (item, f) => f.status === null || item.status === f.status,
      ),
    );

    expect(result.current).toHaveLength(2);
    expect(result.current.map((i) => i.id)).toEqual([1, 3]);
  });

  it("returns the full list when the predicate ignores filters", () => {
    const items = [1, 2, 3];
    const { result } = renderHook(() =>
      useFilteredData(items, { x: null }, () => true),
    );
    expect(result.current).toEqual(items);
  });

  it("memoizes — returns the same array reference when deps don't change", () => {
    const items = [1, 2, 3];
    const filters = { x: null };
    const fn = (n: number, _: typeof filters) => n > 0;
    const { result, rerender } = renderHook(() =>
      useFilteredData(items, filters, fn),
    );

    const firstRef = result.current;
    rerender();
    // useMemo keeps the same reference across renders when deps don't change.
    expect(result.current).toBe(firstRef);
  });
});
