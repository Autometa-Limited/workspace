import { describe, it, expect } from "vitest";
import {
  normalizeToolArgs,
  coerceJsonObject,
  coerceJsonArray,
} from "../normalize-args";

describe("coerceJsonObject", () => {
  it("parses a JSON-string object", () => {
    expect(coerceJsonObject('{"a":1}')).toEqual({ a: 1 });
  });
  it("passes a real object through", () => {
    const o = { a: 1 };
    expect(coerceJsonObject(o)).toBe(o);
  });
  it("returns null for arrays, scalars, null, and invalid JSON", () => {
    expect(coerceJsonObject("[1,2]")).toBeNull();
    expect(coerceJsonObject([1, 2])).toBeNull();
    expect(coerceJsonObject("nope{")).toBeNull();
    expect(coerceJsonObject("")).toBeNull();
    expect(coerceJsonObject(null)).toBeNull();
    expect(coerceJsonObject(undefined)).toBeNull();
    expect(coerceJsonObject(42)).toBeNull();
  });
});

describe("coerceJsonArray", () => {
  it("parses a JSON-string array", () => {
    expect(coerceJsonArray('["a","b"]')).toEqual(["a", "b"]);
  });
  it("passes a real array through", () => {
    const a = [1, 2];
    expect(coerceJsonArray(a)).toBe(a);
  });
  it("returns null for objects, scalars, null, and invalid JSON", () => {
    expect(coerceJsonArray('{"a":1}')).toBeNull();
    expect(coerceJsonArray({ a: 1 })).toBeNull();
    expect(coerceJsonArray("nope[")).toBeNull();
    expect(coerceJsonArray(null)).toBeNull();
    expect(coerceJsonArray(undefined)).toBeNull();
  });
});

describe("normalizeToolArgs — central conversion boundary", () => {
  it("upgrades a JSON-string options arg to an object (create_database_property)", () => {
    const args = {
      name: "Type",
      type: "select",
      options: '{"options":[{"label":"Bug"}]}',
    };
    const out = normalizeToolArgs("create_database_property", args);
    expect(typeof out.options).toBe("object");
    expect((out.options as { options: unknown[] }).options.length).toBe(1);
  });

  it("upgrades a JSON-string config arg (create_database_view)", () => {
    const out = normalizeToolArgs("create_database_view", {
      name: "Board",
      config: '{"groupBy":"Type"}',
    });
    expect(out.config).toEqual({ groupBy: "Type" });
  });

  it("upgrades object + array template args (create_template)", () => {
    const out = normalizeToolArgs("create_template", {
      default_properties: '{"Status":"Backlog"}',
      child_pages: '[{"title":"x"}]',
    });
    expect(out.default_properties).toEqual({ Status: "Backlog" });
    expect(Array.isArray(out.child_pages)).toBe(true);
  });

  it("upgrades a JSON-string values array (create_database_row)", () => {
    const out = normalizeToolArgs("create_database_row", {
      title: "Row",
      values: '[{"property_id":"p1","value":"Done"}]',
    });
    expect(Array.isArray(out.values)).toBe(true);
    expect((out.values as unknown[]).length).toBe(1);
  });

  it("leaves real objects/arrays untouched", () => {
    const opts = { options: [{ label: "Bug" }] };
    const out = normalizeToolArgs("create_database_property", {
      options: opts,
    });
    expect(out.options).toBe(opts);
  });

  it("NEVER touches a non-declared string arg (e.g. title)", () => {
    // A title that happens to look like JSON must survive verbatim.
    const out = normalizeToolArgs("create_database_row", {
      title: '{"not":"parsed"}',
      values: [],
    });
    expect(out.title).toBe('{"not":"parsed"}');
  });

  it("leaves an unparseable declared string as-is (handler rejects it loudly)", () => {
    const out = normalizeToolArgs("create_database_view", { config: "oops{" });
    expect(out.config).toBe("oops{");
  });

  it("is a no-op for tools with no declared JSON args", () => {
    const args = { id: "p1", title: "Hello" };
    expect(normalizeToolArgs("update_workspace_page", args)).toBe(args);
  });
});

describe("normalizeToolArgs — empty-string id coercion", () => {
  it("drops an empty-string parent_id / teamspace_id (avoid uuid '' crash)", () => {
    const out = normalizeToolArgs("create_page", {
      title: "Goals",
      parent_id: "",
      teamspace_id: "",
    });
    expect("parent_id" in out).toBe(false);
    expect("teamspace_id" in out).toBe(false);
    expect(out.title).toBe("Goals");
  });

  it("drops an empty-string database_id / row_id / new_parent_id", () => {
    expect("database_id" in normalizeToolArgs("create_database_row", { database_id: "", values: [] })).toBe(false);
    expect("new_parent_id" in normalizeToolArgs("move_page", { id: "p1", new_parent_id: "" })).toBe(false);
  });

  it("works on tools with no declared JSON args too (universal pass)", () => {
    const out = normalizeToolArgs("get_workspace_page", { id: "" });
    expect("id" in out).toBe(false);
  });

  it("keeps a real uuid id and never touches non-id empty strings", () => {
    const out = normalizeToolArgs("create_page", {
      parent_id: "11111111-2222-3333-4444-555555555555",
      title: "",
    });
    expect(out.parent_id).toBe("11111111-2222-3333-4444-555555555555");
    expect(out.title).toBe(""); // an empty title is a valid value, must survive
  });
});
