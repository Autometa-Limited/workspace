import { describe, it, expect } from "vitest";
import {
  isClosedOkrStatus,
  activeOkrSortRank,
  byRunningFirst,
} from "../okrs";

describe("isClosedOkrStatus", () => {
  it("treats closed and frozen as terminal (hidden from active)", () => {
    expect(isClosedOkrStatus("closed")).toBe(true);
    expect(isClosedOkrStatus("frozen")).toBe(true);
  });
  it("treats running/planning statuses as not closed", () => {
    expect(isClosedOkrStatus("active")).toBe(false);
    expect(isClosedOkrStatus("on_track")).toBe(false);
    expect(isClosedOkrStatus("at_risk")).toBe(false);
    expect(isClosedOkrStatus("draft")).toBe(false);
    expect(isClosedOkrStatus(null)).toBe(false);
  });
});

describe("activeOkrSortRank", () => {
  it("ranks running first, then at-risk/behind, then draft, then unknown", () => {
    expect(activeOkrSortRank("active")).toBe(0);
    expect(activeOkrSortRank("on_track")).toBe(0);
    expect(activeOkrSortRank("at_risk")).toBe(1);
    expect(activeOkrSortRank("behind")).toBe(1);
    expect(activeOkrSortRank("draft")).toBe(2);
    expect(activeOkrSortRank("whatever")).toBe(3);
    expect(activeOkrSortRank(null)).toBe(3);
  });
});

describe("byRunningFirst", () => {
  it("sorts running OKRs to the top, preserving order within a rank", () => {
    const okrs = [
      { id: "d", status: "draft" },
      { id: "a1", status: "active" },
      { id: "b", status: "behind" },
      { id: "a2", status: "active" },
    ];
    const sorted = [...okrs].sort(byRunningFirst).map((o) => o.id);
    // active (a1, a2 in original order) first, then behind, then draft
    expect(sorted).toEqual(["a1", "a2", "b", "d"]);
  });
});
