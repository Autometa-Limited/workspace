/**
 * Core Types Unit Tests
 *
 * Tests for the foundational result type utilities.
 * These are pure functions with no database dependencies.
 */

import { describe, it, expect } from "vitest";
import { ok, err, isOk, isErr, type CoreResult } from "../../types";

describe("CoreResult Utilities", () => {
  describe("ok()", () => {
    it("should create success result with data", () => {
      const result = ok({ id: "1", name: "test" });

      expect(result).toEqual({ ok: true, data: { id: "1", name: "test" } });
      expect(result.ok).toBe(true);
    });

    it("should handle string data", () => {
      const result = ok("success message");

      expect(result).toEqual({ ok: true, data: "success message" });
    });

    it("should handle number data", () => {
      const result = ok(42);

      expect(result).toEqual({ ok: true, data: 42 });
    });

    it("should handle array data", () => {
      const result = ok([1, 2, 3]);

      expect(result).toEqual({ ok: true, data: [1, 2, 3] });
    });

    it("should handle empty array data", () => {
      const result = ok([]);

      expect(result).toEqual({ ok: true, data: [] });
    });

    it("should handle null data", () => {
      const result = ok(null);

      expect(result).toEqual({ ok: true, data: null });
    });

    it("should handle undefined data", () => {
      const result = ok(undefined);

      expect(result).toEqual({ ok: true, data: undefined });
    });

    it("should handle nested object data", () => {
      const result = ok({
        user: { id: "1", profile: { name: "Test" } },
        items: [{ id: "a" }, { id: "b" }],
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.user.profile.name).toBe("Test");
        expect(result.data.items).toHaveLength(2);
      }
    });
  });

  describe("err()", () => {
    it("should create error result with message", () => {
      const result = err("Something went wrong");

      expect(result).toEqual({ ok: false, error: "Something went wrong" });
      expect(result.ok).toBe(false);
    });

    it("should handle empty error message", () => {
      const result = err("");

      expect(result).toEqual({ ok: false, error: "" });
    });

    it("should handle long error messages", () => {
      const longMessage = "Error: ".repeat(100);
      const result = err(longMessage);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe(longMessage);
      }
    });

    it("should preserve special characters in error message", () => {
      const result = err('Error with "quotes" and <brackets> & symbols');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe('Error with "quotes" and <brackets> & symbols');
      }
    });
  });

  describe("isOk()", () => {
    it("should return true for success result", () => {
      const result = ok({ value: 42 });

      expect(isOk(result)).toBe(true);
    });

    it("should return false for error result", () => {
      const result = err("error message");

      expect(isOk(result)).toBe(false);
    });

    it("should narrow type correctly for success", () => {
      const result: CoreResult<{ value: number }> = ok({ value: 42 });

      if (isOk(result)) {
        // TypeScript should know result.data exists
        expect(result.data.value).toBe(42);
      } else {
        // This branch should not execute
        expect.fail("Expected success result");
      }
    });

    it("should work with null data", () => {
      const result = ok(null);

      expect(isOk(result)).toBe(true);
    });

    it("should work with undefined data", () => {
      const result = ok(undefined);

      expect(isOk(result)).toBe(true);
    });
  });

  describe("isErr()", () => {
    it("should return true for error result", () => {
      const result = err("error message");

      expect(isErr(result)).toBe(true);
    });

    it("should return false for success result", () => {
      const result = ok("data");

      expect(isErr(result)).toBe(false);
    });

    it("should narrow type correctly for error", () => {
      const result: CoreResult<string> = err("something failed");

      if (isErr(result)) {
        // TypeScript should know result.error exists
        expect(result.error).toBe("something failed");
      } else {
        // This branch should not execute
        expect.fail("Expected error result");
      }
    });
  });

  describe("Type safety", () => {
    it("should preserve generic type through ok()", () => {
      interface User {
        id: string;
        name: string;
      }

      const user: User = { id: "1", name: "Test" };
      const result = ok(user);

      if (isOk(result)) {
        // TypeScript should infer the correct type
        const _id: string = result.data.id;
        const _name: string = result.data.name;
        expect(_id).toBe("1");
        expect(_name).toBe("Test");
      }
    });

    it("should work with union types", () => {
      type Status = "active" | "inactive";
      const result = ok<Status>("active");

      if (isOk(result)) {
        expect(result.data).toBe("active");
      }
    });

    it("should work with optional properties", () => {
      interface Config {
        name: string;
        value?: number;
      }

      const result = ok<Config>({ name: "test" });

      if (isOk(result)) {
        expect(result.data.name).toBe("test");
        expect(result.data.value).toBeUndefined();
      }
    });
  });

  describe("Edge cases", () => {
    it("should handle boolean false as data", () => {
      const result = ok(false);

      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.data).toBe(false);
      }
    });

    it("should handle zero as data", () => {
      const result = ok(0);

      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.data).toBe(0);
      }
    });

    it("should handle empty string as data", () => {
      const result = ok("");

      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.data).toBe("");
      }
    });
  });
});
