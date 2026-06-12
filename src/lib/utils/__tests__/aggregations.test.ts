import { describe, it, expect } from "vitest";
import {
  AGGREGATION_OPTIONS,
  aggregate,
  optionsForPropertyType,
  type AggregationType,
} from "../aggregations";

describe("AGGREGATION_OPTIONS", () => {
  it("exposes the full Notion-parity menu", () => {
    const values = AGGREGATION_OPTIONS.map((o) => o.value).sort();
    const expected: AggregationType[] = [
      "none",
      "count_all",
      "count_values",
      "count_empty",
      "count_unique",
      "percent_empty",
      "percent_not_empty",
      "sum",
      "avg",
      "median",
      "min",
      "max",
      "range",
      "earliest",
      "latest",
    ].sort() as AggregationType[];
    expect(values).toEqual(expected);
  });

  it("pairs every value with a human label", () => {
    for (const opt of AGGREGATION_OPTIONS) {
      expect(opt.label.length).toBeGreaterThan(0);
    }
  });
});

describe("optionsForPropertyType", () => {
  it("returns all 'all'-applicable options for unknown types", () => {
    const opts = optionsForPropertyType("checkbox");
    const allOnly = AGGREGATION_OPTIONS.filter((o) => o.applicableTo === "all");
    expect(opts.map((o) => o.value)).toEqual(allOnly.map((o) => o.value));
  });

  it("includes numeric aggregations for 'number'", () => {
    const opts = optionsForPropertyType("number").map((o) => o.value);
    expect(opts).toContain("sum");
    expect(opts).toContain("avg");
    expect(opts).toContain("median");
    expect(opts).toContain("range");
    expect(opts).not.toContain("earliest");
  });

  it("includes numeric aggregations for 'rollup' and 'formula'", () => {
    expect(optionsForPropertyType("rollup").map((o) => o.value)).toContain(
      "sum",
    );
    expect(optionsForPropertyType("formula").map((o) => o.value)).toContain(
      "avg",
    );
  });

  it("includes date aggregations for 'date', 'created_time', 'last_edited_time'", () => {
    for (const t of ["date", "created_time", "last_edited_time"]) {
      const opts = optionsForPropertyType(t).map((o) => o.value);
      expect(opts).toContain("earliest");
      expect(opts).toContain("latest");
      expect(opts).not.toContain("sum");
    }
  });
});

describe("aggregate — control branches", () => {
  it("returns null for 'none'", () => {
    expect(aggregate("none", [1, 2, 3])).toBeNull();
  });

  it("returns '0' for count_all on empty input", () => {
    expect(aggregate("count_all", [])).toBe("0");
  });

  it("returns null for any other type on empty input", () => {
    expect(aggregate("count_values", [])).toBeNull();
    expect(aggregate("sum", [])).toBeNull();
    expect(aggregate("earliest", [])).toBeNull();
  });
});

describe("aggregate — counts and percentages", () => {
  const mixed = [1, "x", null, "", undefined, [], 2];

  it("count_all counts every entry including empties", () => {
    expect(aggregate("count_all", mixed)).toBe("7");
  });

  it("count_values counts only non-empties", () => {
    // null, "", undefined, [] are all empty → 3 non-empty (1, "x", 2)
    expect(aggregate("count_values", mixed)).toBe("3");
  });

  it("count_empty counts only empties", () => {
    expect(aggregate("count_empty", mixed)).toBe("4");
  });

  it("count_unique uses JSON.stringify for value identity", () => {
    expect(aggregate("count_unique", [1, 1, 2, "1"])).toBe("3");
    expect(aggregate("count_unique", [{ a: 1 }, { a: 1 }, { a: 2 }])).toBe("2");
  });

  it("percent_empty / percent_not_empty round to int", () => {
    // 4 empty of 7 = 57%, 3 non-empty of 7 = 43%
    expect(aggregate("percent_empty", mixed)).toBe("57%");
    expect(aggregate("percent_not_empty", mixed)).toBe("43%");
  });

  it("formats thousand separators on large counts", () => {
    const values = Array(1000).fill(1);
    expect(aggregate("count_all", values)).toBe("1,000");
  });
});

describe("aggregate — numeric reductions", () => {
  it("sum adds numeric cells, coerces numeric strings", () => {
    expect(aggregate("sum", [1, 2, "3", 4])).toBe("10");
  });

  it("avg returns a decimal when not whole, integer otherwise", () => {
    expect(aggregate("avg", [1, 2, 3])).toBe("2");
    expect(aggregate("avg", [1, 2])).toBe("1.5");
  });

  it("median picks the middle for odd counts", () => {
    expect(aggregate("median", [3, 1, 2])).toBe("2");
  });

  it("median averages the two middles for even counts", () => {
    expect(aggregate("median", [1, 2, 3, 4])).toBe("2.5");
  });

  it("min / max / range work over numerics", () => {
    expect(aggregate("min", [3, 1, 2])).toBe("1");
    expect(aggregate("max", [3, 1, 2])).toBe("3");
    expect(aggregate("range", [3, 1, 5])).toBe("4");
  });

  it("returns null when nothing parses as a number", () => {
    expect(aggregate("sum", ["abc", "def", null])).toBeNull();
    expect(aggregate("avg", [{}, []])).toBeNull();
  });

  it("drops NaN and Infinity (Number.isFinite gate)", () => {
    // "abc" → NaN, null → null, "5" → 5 → only 5 counted
    expect(aggregate("sum", ["abc", null, "5"])).toBe("5");
  });

  it("clamps floats to 2 decimal places", () => {
    expect(aggregate("avg", [1, 2.333333])).toBe("1.67");
  });
});

describe("aggregate — date reductions", () => {
  it("earliest picks the smallest date", () => {
    const result = aggregate("earliest", [
      "2023-06-15",
      "2022-01-01",
      "2024-12-31",
    ]);
    // Locale-dependent but must contain the year
    expect(result).toMatch(/2022/);
  });

  it("latest picks the largest date", () => {
    const result = aggregate("latest", [
      "2023-06-15",
      "2022-01-01",
      "2024-12-31",
    ]);
    expect(result).toMatch(/2024/);
  });

  it("accepts Date instances directly", () => {
    const d1 = new Date("2020-01-01");
    const d2 = new Date("2021-01-01");
    const result = aggregate("earliest", [d2, d1]);
    expect(result).toMatch(/2020/);
  });

  it("returns null when no entries parse as dates", () => {
    expect(aggregate("earliest", ["not-a-date", 42, null])).toBeNull();
  });

  it("ignores unparseable dates inline with valid ones", () => {
    const result = aggregate("latest", [
      "not-a-date",
      "2030-01-01",
      "still-not",
    ]);
    expect(result).toMatch(/2030/);
  });
});
