import { describe, it, expect } from "vitest";
import {
  applyRollup,
  parseRollupConfig,
  ROLLUP_AGGREGATIONS,
  type RollupAggregation,
} from "../rollup";

describe("ROLLUP_AGGREGATIONS", () => {
  it("exposes every aggregation type the union defines", () => {
    const expected: RollupAggregation[] = [
      "show_original",
      "count_all",
      "count_values",
      "count_unique",
      "sum",
      "average",
      "min",
      "max",
      "median",
      "range",
      "percent_empty",
      "percent_not_empty",
    ];
    expect(ROLLUP_AGGREGATIONS.map((a) => a.value).sort()).toEqual(
      expected.sort(),
    );
  });

  it("pairs every value with a human label", () => {
    for (const a of ROLLUP_AGGREGATIONS) {
      expect(a.label.length).toBeGreaterThan(0);
    }
  });
});

describe("applyRollup — show_original", () => {
  it("returns null for an empty list", () => {
    expect(applyRollup([], "show_original")).toBeNull();
  });

  it("returns null when every value is empty", () => {
    expect(applyRollup([null, "", undefined, []], "show_original")).toBeNull();
  });

  it("unwraps a single value instead of returning a 1-length array", () => {
    expect(applyRollup(["only"], "show_original")).toBe("only");
  });

  it("returns the flat list when multiple non-empty values exist", () => {
    expect(applyRollup(["a", "b", "c"], "show_original")).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("flattens nested arrays (multi-select / multi-person case)", () => {
    expect(applyRollup([["a", "b"], ["c"], "d"], "show_original")).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("skips empties while flattening", () => {
    expect(applyRollup([["x", "", null], [], "y"], "show_original")).toEqual([
      "x",
      "y",
    ]);
  });
});

describe("applyRollup — counts", () => {
  it("count_all counts every slot, including empties", () => {
    expect(applyRollup([1, null, "", 4], "count_all")).toBe(4);
  });

  it("count_values counts only non-empty slots", () => {
    expect(applyRollup([1, null, "", 4], "count_values")).toBe(2);
  });

  it("count_unique dedupes primitive values", () => {
    expect(applyRollup([1, 2, 2, 3, 3, 3], "count_unique")).toBe(3);
  });

  it("count_unique expands arrays to their items", () => {
    expect(applyRollup([["a", "b"], ["b", "c"], "c"], "count_unique")).toBe(3);
  });

  it("count_unique dedupes object values via stable key", () => {
    expect(
      applyRollup([{ id: "a" }, { id: "a" }, { id: "b" }], "count_unique"),
    ).toBe(2);
  });

  it("count_unique ignores empties inside arrays too", () => {
    expect(applyRollup([["x", "", null], ["x"]], "count_unique")).toBe(1);
  });
});

describe("applyRollup — numeric aggregations", () => {
  it("sum adds up numbers", () => {
    expect(applyRollup([1, 2, 3], "sum")).toBe(6);
  });

  it("sum coerces numeric strings", () => {
    expect(applyRollup(["10", "5", "not-a-number"], "sum")).toBe(15);
  });

  it("sum returns 0 when nothing is numeric", () => {
    expect(applyRollup(["x", null, undefined], "sum")).toBe(0);
  });

  it("average ignores non-numeric entries", () => {
    expect(applyRollup([2, 4, "nope"], "average")).toBe(3);
  });

  it("average returns null when every value is non-numeric", () => {
    expect(applyRollup(["a", null], "average")).toBeNull();
  });

  it("min picks the smallest numeric value", () => {
    expect(applyRollup([5, 2, 9, 7], "min")).toBe(2);
  });

  it("max picks the largest numeric value", () => {
    expect(applyRollup([5, 2, 9, 7], "max")).toBe(9);
  });

  it("min/max parse ISO date strings via epoch ms", () => {
    const minResult = applyRollup(
      ["2026-02-01", "2026-01-15", "2026-03-10"],
      "min",
    );
    const expectedMin = Date.parse("2026-01-15");
    expect(minResult).toBe(expectedMin);
  });

  it("min/max accept Date instances", () => {
    const d1 = new Date("2025-01-01");
    const d2 = new Date("2026-06-01");
    expect(applyRollup([d1, d2], "max")).toBe(d2.getTime());
  });

  it("min/max return null on all-invalid input", () => {
    expect(applyRollup(["nope", null], "min")).toBeNull();
    expect(applyRollup(["nope", null], "max")).toBeNull();
  });

  it("median returns the middle value for odd-length lists", () => {
    expect(applyRollup([1, 5, 3], "median")).toBe(3);
  });

  it("median averages the two middle values for even-length lists", () => {
    expect(applyRollup([1, 2, 3, 4], "median")).toBe(2.5);
  });

  it("median returns null when nothing is numeric", () => {
    expect(applyRollup(["a", null], "median")).toBeNull();
  });

  it("range returns max - min", () => {
    expect(applyRollup([3, 10, 7], "range")).toBe(7);
  });

  it("range returns null on all-invalid input", () => {
    expect(applyRollup([null, "nope"], "range")).toBeNull();
  });
});

describe("applyRollup — percentages", () => {
  it("percent_empty reflects share of empty slots", () => {
    expect(applyRollup([null, "", 1, 2], "percent_empty")).toBe(50);
  });

  it("percent_not_empty reflects share of non-empty slots", () => {
    expect(applyRollup([null, "", 1, 2], "percent_not_empty")).toBe(50);
  });

  it("percent_empty is 0 on an empty list (avoids div-by-zero)", () => {
    expect(applyRollup([], "percent_empty")).toBe(0);
  });

  it("percent_not_empty is 0 on an empty list", () => {
    expect(applyRollup([], "percent_not_empty")).toBe(0);
  });

  it("percent_empty is 100 when every slot is empty", () => {
    expect(applyRollup([null, "", []], "percent_empty")).toBe(100);
  });
});

describe("applyRollup — unknown aggregation", () => {
  it("returns null for an aggregation not in the union", () => {
    expect(applyRollup([1, 2, 3], "bogus" as RollupAggregation)).toBeNull();
  });
});

describe("parseRollupConfig", () => {
  it("returns null when options is missing", () => {
    expect(parseRollupConfig(null)).toBeNull();
    expect(parseRollupConfig(undefined)).toBeNull();
  });

  it("returns null when required ids are missing or not strings", () => {
    expect(parseRollupConfig({ aggregation: "sum" })).toBeNull();
    expect(
      parseRollupConfig({
        relation_property_id: "rel",
        aggregation: "sum",
      }),
    ).toBeNull();
    expect(
      parseRollupConfig({
        relation_property_id: 42,
        target_property_id: "t",
        aggregation: "sum",
      }),
    ).toBeNull();
  });

  it("returns null when aggregation is missing or not a string", () => {
    expect(
      parseRollupConfig({
        relation_property_id: "rel",
        target_property_id: "tgt",
      }),
    ).toBeNull();
    expect(
      parseRollupConfig({
        relation_property_id: "rel",
        target_property_id: "tgt",
        aggregation: 5,
      }),
    ).toBeNull();
  });

  it("returns null when aggregation isn't one we recognise", () => {
    expect(
      parseRollupConfig({
        relation_property_id: "rel",
        target_property_id: "tgt",
        aggregation: "does_not_exist",
      }),
    ).toBeNull();
  });

  it("returns the parsed config on a valid options blob", () => {
    expect(
      parseRollupConfig({
        relation_property_id: "rel",
        target_property_id: "tgt",
        aggregation: "sum",
      }),
    ).toEqual({
      relation_property_id: "rel",
      target_property_id: "tgt",
      aggregation: "sum",
    });
  });
});
