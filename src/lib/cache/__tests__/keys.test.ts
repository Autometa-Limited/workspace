import { describe, it, expect } from "vitest";
import { cacheKeys } from "../keys";

describe("cacheKeys", () => {
  it("all builders prefix with v1: so a version bump invalidates", () => {
    const samples = [
      cacheKeys.tree("o1"),
      cacheKeys.teamspaces("o1"),
      cacheKeys.favorites("o1"),
      cacheKeys.pageMeta("p1"),
      cacheKeys.pageContent("p1"),
      cacheKeys.children("p1"),
      cacheKeys.dbProperties("d1"),
      cacheKeys.dbViews("d1"),
      cacheKeys.dbRows("d1"),
    ];
    for (const key of samples) expect(key).toMatch(/^v1:/);
  });

  it("tree key includes orgId", () => {
    expect(cacheKeys.tree("org-abc")).toBe("v1:tree:org-abc");
  });

  it("teamspaces key includes orgId", () => {
    expect(cacheKeys.teamspaces("org-x")).toBe("v1:teamspaces:org-x");
  });

  it("favorites key includes orgId", () => {
    expect(cacheKeys.favorites("org-y")).toBe("v1:favorites:org-y");
  });

  it("pageMeta and pageContent are distinct prefixes", () => {
    const meta = cacheKeys.pageMeta("p1");
    const content = cacheKeys.pageContent("p1");
    expect(meta).not.toBe(content);
    expect(meta).toBe("v1:page:meta:p1");
    expect(content).toBe("v1:page:content:p1");
  });

  it("children key uses parent id", () => {
    expect(cacheKeys.children("parent-1")).toBe("v1:children:parent-1");
  });

  it("dbProperties / dbViews / dbRows are distinct under the same db", () => {
    expect(cacheKeys.dbProperties("d1")).toBe("v1:db:props:d1");
    expect(cacheKeys.dbViews("d1")).toBe("v1:db:views:d1");
    expect(cacheKeys.dbRows("d1")).toBe("v1:db:rows:d1");
  });

  it("different ids produce different keys (sanity)", () => {
    expect(cacheKeys.pageMeta("a")).not.toBe(cacheKeys.pageMeta("b"));
  });
});
