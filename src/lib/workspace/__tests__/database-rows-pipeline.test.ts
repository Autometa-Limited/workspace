import { describe, it, expect } from "vitest";
import type { WorkspacePage, DatabaseProperty } from "@/lib/actions/workspace";
import {
  applyFilters,
  applySort,
  applySearch,
  filterSortSearchRows,
  type ViewFilter,
} from "@/lib/workspace/database-rows-pipeline";

// Minimal fixtures — the pipeline only reads id/title from rows and id/type
// from properties.
const row = (id: string, title: string): WorkspacePage =>
  ({ id, title }) as WorkspacePage;
const prop = (id: string, type: string): DatabaseProperty =>
  ({ id, type }) as DatabaseProperty;

const TITLE = prop("p_title", "title");
const STATUS = prop("p_status", "status");
const DUE = prop("p_due", "date");
const SCORE = prop("p_score", "number");

const rows = [
  row("r1", "Alpha"),
  row("r2", "Beta"),
  row("r3", "Gamma"),
];
const values: Record<string, Record<string, unknown>> = {
  r1: { p_status: "Done", p_due: "2026-01-10", p_score: "10" },
  r2: { p_status: "In Progress", p_due: "2026-03-01", p_score: "2" },
  r3: { p_status: "", p_due: "", p_score: "" },
};
const props = [TITLE, STATUS, DUE, SCORE];

describe("applyFilters", () => {
  it("returns all rows when there are no filters", () => {
    expect(applyFilters(rows, values, [], props, TITLE.id)).toHaveLength(3);
  });

  it("filters by equals on a status value", () => {
    const f: ViewFilter[] = [
      { propertyId: STATUS.id, operator: "equals", value: "Done" },
    ];
    expect(applyFilters(rows, values, f, props).map((r) => r.id)).toEqual([
      "r1",
    ]);
  });

  it("filters by contains and is case-insensitive", () => {
    const f: ViewFilter[] = [
      { propertyId: STATUS.id, operator: "contains", value: "progress" },
    ];
    expect(applyFilters(rows, values, f, props).map((r) => r.id)).toEqual([
      "r2",
    ]);
  });

  it("filters by is_empty / is_not_empty", () => {
    const empty: ViewFilter[] = [
      { propertyId: STATUS.id, operator: "is_empty", value: "" },
    ];
    const notEmpty: ViewFilter[] = [
      { propertyId: STATUS.id, operator: "is_not_empty", value: "" },
    ];
    expect(applyFilters(rows, values, empty, props).map((r) => r.id)).toEqual([
      "r3",
    ]);
    expect(
      applyFilters(rows, values, notEmpty, props).map((r) => r.id),
    ).toEqual(["r1", "r2"]);
  });

  it("matches the title property against row.title", () => {
    const f: ViewFilter[] = [
      { propertyId: TITLE.id, operator: "contains", value: "alph" },
    ];
    expect(
      applyFilters(rows, values, f, props, TITLE.id).map((r) => r.id),
    ).toEqual(["r1"]);
  });
});

describe("applySort", () => {
  it("returns rows unchanged when no sort column", () => {
    expect(applySort(rows, values, props, undefined, "asc").map((r) => r.id)).toEqual(
      ["r1", "r2", "r3"],
    );
  });

  it("sorts by title ascending and descending", () => {
    expect(
      applySort(rows, values, props, TITLE.id, "asc", TITLE.id).map((r) => r.id),
    ).toEqual(["r1", "r2", "r3"]);
    expect(
      applySort(rows, values, props, TITLE.id, "desc", TITLE.id).map((r) => r.id),
    ).toEqual(["r3", "r2", "r1"]);
  });

  it("sorts dates chronologically (not lexically) and pushes empties last", () => {
    const sorted = applySort(rows, values, props, DUE.id, "asc").map((r) => r.id);
    expect(sorted).toEqual(["r1", "r2", "r3"]); // r3 has empty date → bottom
  });

  it("sorts numbers numerically, empties last regardless of direction", () => {
    const asc = applySort(rows, values, props, SCORE.id, "asc").map((r) => r.id);
    expect(asc).toEqual(["r2", "r1", "r3"]); // 2 < 10, empty last
    const desc = applySort(rows, values, props, SCORE.id, "desc").map((r) => r.id);
    expect(desc).toEqual(["r1", "r2", "r3"]); // 10 > 2, empty still last
  });
});

describe("applySearch", () => {
  it("returns all rows for an empty query", () => {
    expect(applySearch(rows, values, "  ").map((r) => r.id)).toEqual([
      "r1",
      "r2",
      "r3",
    ]);
  });

  it("matches the row title", () => {
    expect(applySearch(rows, values, "beta").map((r) => r.id)).toEqual(["r2"]);
  });

  it("matches a string value in the row's values", () => {
    expect(applySearch(rows, values, "done").map((r) => r.id)).toEqual(["r1"]);
  });
});

describe("filterSortSearchRows", () => {
  it("applies filter → sort → search in order", () => {
    const out = filterSortSearchRows({
      rows,
      values,
      filters: [
        { propertyId: STATUS.id, operator: "is_not_empty", value: "" },
      ],
      properties: props,
      sortBy: SCORE.id,
      sortDir: "asc",
      searchQuery: "",
      titlePropId: TITLE.id,
    });
    // r3 filtered out (empty status); remaining sorted by score asc.
    expect(out.map((r) => r.id)).toEqual(["r2", "r1"]);
  });

  it("search narrows the already filtered+sorted set", () => {
    const out = filterSortSearchRows({
      rows,
      values,
      filters: [
        { propertyId: STATUS.id, operator: "is_not_empty", value: "" },
      ],
      properties: props,
      sortBy: SCORE.id,
      sortDir: "asc",
      searchQuery: "alpha",
      titlePropId: TITLE.id,
    });
    expect(out.map((r) => r.id)).toEqual(["r1"]);
  });
});
