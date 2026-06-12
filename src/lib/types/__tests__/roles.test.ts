import { describe, it, expect } from "vitest";
import {
  getRoleLabel,
  getRoleColor,
  ROLE_CONFIG,
  type UserRole,
} from "../roles";

describe("ROLE_CONFIG", () => {
  it("covers both declared roles", () => {
    expect(Object.keys(ROLE_CONFIG).sort()).toEqual(["member", "org_owner"]);
  });

  it("every role has label/description/color/textColor", () => {
    for (const role of ["org_owner", "member"] as UserRole[]) {
      const config = ROLE_CONFIG[role];
      expect(config.label.length).toBeGreaterThan(0);
      expect(config.description.length).toBeGreaterThan(0);
      expect(config.color.length).toBeGreaterThan(0);
      expect(config.textColor.length).toBeGreaterThan(0);
    }
  });
});

describe("getRoleLabel", () => {
  it("returns the human label for a known role", () => {
    expect(getRoleLabel("org_owner")).toBe("Owner");
    expect(getRoleLabel("member")).toBe("Member");
  });

  it("falls back to the raw role string when unknown", () => {
    expect(getRoleLabel("ghost" as UserRole)).toBe("ghost");
  });
});

describe("getRoleColor", () => {
  it("returns the badge colour for a known role", () => {
    expect(getRoleColor("org_owner")).toBe("bg-purple-500");
    expect(getRoleColor("member")).toBe("bg-blue-500");
  });

  it("falls back to gray for an unknown role", () => {
    expect(getRoleColor("ghost" as UserRole)).toBe("bg-gray-500");
  });
});
