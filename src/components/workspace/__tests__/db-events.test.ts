// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { DB_MUTATED_EVENT, notifyDbMutated } from "../db-events";

// db-events is the same-tab signal that lets an inline database embed refetch
// after its table is edited (rename a column, add a property, etc.). These
// tests pin the contract the embed listener depends on: a CustomEvent named
// DB_MUTATED_EVENT carrying { databaseId }, and a no-op for an empty id.

describe("notifyDbMutated", () => {
  afterEach(() => vi.restoreAllMocks());

  it("dispatches DB_MUTATED_EVENT with the databaseId in detail", () => {
    const handler = vi.fn();
    window.addEventListener(DB_MUTATED_EVENT, handler);

    notifyDbMutated("db-123");

    expect(handler).toHaveBeenCalledTimes(1);
    const evt = handler.mock.calls[0][0] as CustomEvent<{ databaseId: string }>;
    expect(evt.detail.databaseId).toBe("db-123");

    window.removeEventListener(DB_MUTATED_EVENT, handler);
  });

  it("does nothing when the databaseId is empty/undefined", () => {
    const handler = vi.fn();
    window.addEventListener(DB_MUTATED_EVENT, handler);

    notifyDbMutated("");
    notifyDbMutated(undefined);

    expect(handler).not.toHaveBeenCalled();

    window.removeEventListener(DB_MUTATED_EVENT, handler);
  });

  it("only the matching listener acts on its databaseId", () => {
    const seen: string[] = [];
    const handler = (e: Event) => {
      const id = (e as CustomEvent<{ databaseId?: string }>).detail?.databaseId;
      if (id === "db-A") seen.push(id);
    };
    window.addEventListener(DB_MUTATED_EVENT, handler);

    notifyDbMutated("db-A");
    notifyDbMutated("db-B");

    expect(seen).toEqual(["db-A"]);

    window.removeEventListener(DB_MUTATED_EVENT, handler);
  });
});
