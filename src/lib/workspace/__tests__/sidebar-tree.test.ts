import { describe, it, expect } from "vitest";
import {
  selectTopLevelPages,
  pagesInTeamspace,
  selectChildPages,
  excludeHidden,
  reorderByIds,
  type SidebarPageNode,
} from "@/lib/workspace/sidebar-tree";

const node = (p: Partial<SidebarPageNode> & { id: string }): SidebarPageNode => ({
  title: p.id,
  icon: null,
  page_type: "page",
  parent_id: null,
  teamspace_id: null,
  ...p,
});

const pages: SidebarPageNode[] = [
  node({ id: "root1" }),
  node({ id: "root2", teamspace_id: "ts1" }),
  node({ id: "child1", parent_id: "root1" }),
  node({ id: "db1", page_type: "database" }),
  node({ id: "row1", page_type: "database_row", parent_id: "db1" }),
  node({ id: "rootRow", page_type: "database_row" }),
];

describe("selectTopLevelPages", () => {
  it("keeps parentless non-row pages, drops children and rows", () => {
    expect(selectTopLevelPages(pages).map((p) => p.id)).toEqual([
      "root1",
      "root2",
      "db1",
    ]);
  });

  it("excludes a top-level database row", () => {
    expect(selectTopLevelPages(pages).some((p) => p.id === "rootRow")).toBe(
      false,
    );
  });
});

describe("pagesInTeamspace", () => {
  it("returns top-level pages for a given teamspace", () => {
    expect(pagesInTeamspace(pages, "ts1").map((p) => p.id)).toEqual(["root2"]);
  });

  it("treats null as the Private bucket", () => {
    expect(pagesInTeamspace(pages, null).map((p) => p.id)).toEqual([
      "root1",
      "db1",
    ]);
  });
});

describe("selectChildPages", () => {
  it("returns immediate children excluding database rows", () => {
    expect(selectChildPages(pages, "root1").map((p) => p.id)).toEqual([
      "child1",
    ]);
    // db1's only child is a row → no sidebar children.
    expect(selectChildPages(pages, "db1")).toHaveLength(0);
  });
});

describe("excludeHidden", () => {
  it("returns the same list when nothing is hidden", () => {
    const list = [{ id: "a" }, { id: "b" }];
    expect(excludeHidden(list, new Set())).toBe(list);
  });

  it("drops hidden ids", () => {
    const list = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(excludeHidden(list, new Set(["b"])).map((p) => p.id)).toEqual([
      "a",
      "c",
    ]);
  });
});

describe("reorderByIds", () => {
  const list = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];

  it("moves an item down to the target slot", () => {
    expect(reorderByIds(list, "a", "c").map((p) => p.id)).toEqual([
      "b",
      "c",
      "a",
      "d",
    ]);
  });

  it("moves an item up to the target slot", () => {
    expect(reorderByIds(list, "d", "b").map((p) => p.id)).toEqual([
      "a",
      "d",
      "b",
      "c",
    ]);
  });

  it("returns the same reference when active === over", () => {
    expect(reorderByIds(list, "b", "b")).toBe(list);
  });

  it("returns the original when an id is missing", () => {
    expect(reorderByIds(list, "x", "b")).toBe(list);
    expect(reorderByIds(list, "a", "z")).toBe(list);
  });

  it("does not mutate the input array", () => {
    const copy = [...list];
    reorderByIds(list, "a", "d");
    expect(list).toEqual(copy);
  });
});
