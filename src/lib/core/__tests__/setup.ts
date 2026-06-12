/**
 * Test Setup Utilities
 *
 * Provides mock Supabase client and helper functions for unit tests.
 */

import { vi, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

type MockFn = ReturnType<typeof vi.fn>;

export interface MockSupabaseClient {
  from: MockFn;
  select: MockFn;
  insert: MockFn;
  update: MockFn;
  delete: MockFn;
  eq: MockFn;
  neq: MockFn;
  in: MockFn;
  is: MockFn;
  not: MockFn;
  or: MockFn;
  order: MockFn;
  limit: MockFn;
  range: MockFn;
  gte: MockFn;
  lte: MockFn;
  gt: MockFn;
  lt: MockFn;
  contains: MockFn;
  containedBy: MockFn;
  ilike: MockFn;
  like: MockFn;
  match: MockFn;
  single: MockFn;
  maybeSingle: MockFn;
}

interface MockSupabaseResult {
  client: MockSupabaseClient;
  mockResult: (data: unknown, error?: unknown) => void;
  mockError: (message: string) => void;
  mockSequence: (results: Array<{ data?: unknown; error?: unknown }>) => void;
  reset: () => void;
}

/**
 * Creates a chainable mock Supabase client for unit tests.
 *
 * Usage:
 * ```typescript
 * const { client, mockResult, reset } = createMockSupabase();
 *
 * mockResult([{ id: "1", title: "Test" }]);
 * const result = await someCore(args, ctx, client as unknown as SupabaseClient);
 *
 * reset(); // Clean up between tests
 * ```
 */
export function createMockSupabase(): MockSupabaseResult {
  let pendingResults: Array<{ data: unknown; error: unknown }> = [];
  let callIndex = 0;

  const getNextResult = () => {
    if (pendingResults.length === 0) {
      return { data: null, error: null };
    }
    if (callIndex >= pendingResults.length) {
      // Return last result for additional calls
      return pendingResults[pendingResults.length - 1];
    }
    return pendingResults[callIndex++];
  };

  const createThenable = () => ({
    then: (resolve: (value: { data: unknown; error: unknown }) => void) =>
      Promise.resolve(getNextResult()).then(resolve),
  });

  const client: MockSupabaseClient = {
    from: vi.fn(),
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    eq: vi.fn(),
    neq: vi.fn(),
    in: vi.fn(),
    is: vi.fn(),
    not: vi.fn(),
    or: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    range: vi.fn(),
    gte: vi.fn(),
    lte: vi.fn(),
    gt: vi.fn(),
    lt: vi.fn(),
    contains: vi.fn(),
    containedBy: vi.fn(),
    ilike: vi.fn(),
    like: vi.fn(),
    match: vi.fn(),
    single: vi.fn(),
    maybeSingle: vi.fn(),
  };

  // Set up chaining - all methods return the client for chaining
  const chainMethods: (keyof MockSupabaseClient)[] = [
    "from",
    "select",
    "insert",
    "update",
    "delete",
    "eq",
    "neq",
    "in",
    "is",
    "not",
    "or",
    "order",
    "limit",
    "range",
    "gte",
    "lte",
    "gt",
    "lt",
    "contains",
    "containedBy",
    "ilike",
    "like",
    "match",
  ];

  chainMethods.forEach((method) => {
    client[method].mockImplementation(() => ({
      ...client,
      ...createThenable(),
    }));
  });

  // Terminal methods resolve with the pending result
  client.single.mockImplementation(() => Promise.resolve(getNextResult()));
  client.maybeSingle.mockImplementation(() => Promise.resolve(getNextResult()));

  return {
    client,
    mockResult: (data: unknown, error: unknown = null) => {
      pendingResults = [{ data, error }];
      callIndex = 0;
    },
    mockError: (message: string) => {
      pendingResults = [{ data: null, error: { message, code: "ERROR" } }];
      callIndex = 0;
    },
    mockSequence: (results: Array<{ data?: unknown; error?: unknown }>) => {
      pendingResults = results.map((r) => ({
        data: r.data ?? null,
        error: r.error || null,
      }));
      callIndex = 0;
    },
    reset: () => {
      pendingResults = [];
      callIndex = 0;
      vi.clearAllMocks();
      // Re-setup chaining after reset
      chainMethods.forEach((method) => {
        client[method].mockImplementation(() => ({
          ...client,
          ...createThenable(),
        }));
      });
      client.single.mockImplementation(() => Promise.resolve(getNextResult()));
      client.maybeSingle.mockImplementation(() =>
        Promise.resolve(getNextResult()),
      );
    },
  };
}

/**
 * Type-safe cast for passing mock client to core functions
 */
export function asSupabase(client: MockSupabaseClient): SupabaseClient {
  return client as unknown as SupabaseClient;
}

/**
 * Helper to verify a specific table was queried
 */
export function expectTableQuery(
  client: MockSupabaseClient,
  tableName: string,
) {
  expect(client.from).toHaveBeenCalledWith(tableName);
}

/**
 * Helper to verify audit logging was called
 */
export function expectAuditLog(
  logFn: MockFn,
  entityType: string,
  action?: "create" | "update" | "delete",
) {
  expect(logFn).toHaveBeenCalled();
  const calls = logFn.mock.calls;
  const matchingCall = calls.find((call: unknown[]) => call[0] === entityType);
  expect(matchingCall).toBeDefined();
}
