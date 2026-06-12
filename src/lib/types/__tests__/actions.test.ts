import { describe, it, expect } from "vitest";
import {
  success,
  successVoid,
  error,
  isSuccess,
  isError,
  getPostgresErrorMessage,
  POSTGRES_ERROR_MESSAGES,
} from "../actions";

describe("success", () => {
  it("wraps data in a success result", () => {
    expect(success({ id: 1 })).toEqual({ success: true, data: { id: 1 } });
  });

  it("accepts void data", () => {
    expect(success(undefined)).toEqual({ success: true, data: undefined });
  });
});

describe("successVoid", () => {
  it("returns a success result with no data field", () => {
    expect(successVoid()).toEqual({ success: true });
  });
});

describe("error", () => {
  it("wraps a string in an error result", () => {
    expect(error("Not found")).toEqual({
      success: false,
      error: "Not found",
    });
  });
});

describe("isSuccess / isError type guards", () => {
  it("isSuccess is true for success results, false for errors", () => {
    expect(isSuccess(success({ id: 1 }))).toBe(true);
    expect(isSuccess(error("nope"))).toBe(false);
  });

  it("isError is true for error results, false for success", () => {
    expect(isError(error("nope"))).toBe(true);
    expect(isError(success({ id: 1 }))).toBe(false);
  });
});

describe("getPostgresErrorMessage", () => {
  it("maps known Postgres codes to friendly messages", () => {
    expect(getPostgresErrorMessage("23505", "fallback")).toBe(
      POSTGRES_ERROR_MESSAGES["23505"],
    );
    expect(getPostgresErrorMessage("23503", "fallback")).toBe(
      POSTGRES_ERROR_MESSAGES["23503"],
    );
    expect(getPostgresErrorMessage("PGRST116", "fallback")).toBe(
      POSTGRES_ERROR_MESSAGES["PGRST116"],
    );
  });

  it("falls back to the given message for unknown codes", () => {
    expect(getPostgresErrorMessage("99999", "Something broke")).toBe(
      "Something broke",
    );
    expect(getPostgresErrorMessage("", "empty code")).toBe("empty code");
  });
});
