import { describe, it, expect } from "vitest";

import { orgHasFeature } from "../organizations";

describe("lib/types — runtime helpers", () => {
  describe("organizations.orgHasFeature", () => {
    it("returns false for null org", () => {
      expect(orgHasFeature(null, "okr")).toBe(false);
    });

    it("returns true when feature is present", () => {
      const org = { settings: { features: ["okr", "workspace"] } } as never;
      expect(orgHasFeature(org, "workspace")).toBe(true);
    });

    it("returns false when feature is missing", () => {
      const org = { settings: { features: ["okr"] } } as never;
      expect(orgHasFeature(org, "workspace")).toBe(false);
    });

    it("returns false when settings is missing", () => {
      const org = {} as never;
      expect(orgHasFeature(org, "okr")).toBe(false);
    });
  });
});
