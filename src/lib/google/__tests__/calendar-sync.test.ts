import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  pushRowToGoogleCalendar,
  deleteRowFromGoogleCalendar,
} from "../calendar-sync";

// Mock supabase + oauth so tests run without network or DB.
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(),
}));
vi.mock("../oauth", () => ({
  getAccessTokenForPerson: vi.fn(),
}));

import { createAdminClient } from "@/lib/supabase/server";
import { getAccessTokenForPerson } from "../oauth";

// Helper: build a supabase mock whose `.from(table)` returns a
// per-table query builder. Each table key maps to the row that gets
// returned by `.maybeSingle()` / `.select()` etc. — tests configure
// the rows they need and the rest stay empty.
function buildSupabase(tables: Record<string, unknown[]>) {
  return {
    from: vi.fn((tableName: string) => {
      const rows = tables[tableName] ?? [];
      const result = { data: rows.length > 0 ? rows[0] : null };
      const listResult = { data: rows };

      const chain: Record<string, unknown> = {};
      const builder = () => chain;
      chain.select = vi.fn(() => chain);
      chain.eq = vi.fn(() => chain);
      chain.maybeSingle = vi.fn().mockResolvedValue(result);
      chain.single = vi.fn().mockResolvedValue(result);
      // Some queries chain `.eq("col", v)` multiple times then resolve
      // the promise directly without `.maybeSingle()`. Make the chain
      // thenable to also resolve to the list result for those paths.
      chain.then = (onResolve: (v: unknown) => unknown) =>
        Promise.resolve(listResult).then(onResolve);
      chain.upsert = vi.fn().mockResolvedValue({ error: null });
      chain.delete = vi.fn(() => chain);
      void builder;
      return chain;
    }),
  };
}

describe("pushRowToGoogleCalendar — error branches", () => {
  beforeEach(() => {
    vi.mocked(createAdminClient).mockReset();
    vi.mocked(getAccessTokenForPerson).mockReset();
  });

  it("returns row_not_found when the row doesn't exist", async () => {
    const supabase = buildSupabase({ database_rows: [] });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);

    const res = await pushRowToGoogleCalendar({
      rowId: "missing",
      personId: "p1",
      origin: "https://example.com",
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("row_not_found");
  });

  it("returns no_date_property when the database has no date column", async () => {
    const supabase = buildSupabase({
      database_rows: [
        {
          id: "r1",
          database_id: "db1",
          org_id: "org1",
          title: "Row 1",
          properties: {},
        },
      ],
      database_views: [],
      database_properties: [
        // text-only — no date column
        { id: "p1", name: "Name", type: "text", options: null },
      ],
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);

    const res = await pushRowToGoogleCalendar({
      rowId: "r1",
      personId: "p1",
      origin: "https://example.com",
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("no_date_property");
  });
});

describe("deleteRowFromGoogleCalendar", () => {
  beforeEach(() => {
    vi.mocked(createAdminClient).mockReset();
    vi.mocked(getAccessTokenForPerson).mockReset();
  });

  it("is a no-op when no mapping exists", async () => {
    const supabase = buildSupabase({ google_calendar_events: [] });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);

    const res = await deleteRowFromGoogleCalendar({
      rowId: "r1",
      personId: "p1",
      origin: "https://example.com",
    });
    expect(res.ok).toBe(true);
    expect(res.reason).toBe("no_mapping");
  });

  it("returns not_connected when mapping exists but user has no token", async () => {
    const supabase = buildSupabase({
      google_calendar_events: [
        { google_event_id: "ev1", calendar_id: "primary" },
      ],
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);
    vi.mocked(getAccessTokenForPerson).mockResolvedValue(null);

    const res = await deleteRowFromGoogleCalendar({
      rowId: "r1",
      personId: "p1",
      origin: "https://example.com",
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("not_connected");
  });

  it("treats Google 410/404 as success (event already deleted)", async () => {
    const supabase = buildSupabase({
      google_calendar_events: [
        { google_event_id: "ev1", calendar_id: "primary" },
      ],
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(createAdminClient).mockResolvedValue(supabase as any);
    vi.mocked(getAccessTokenForPerson).mockResolvedValue({
      accessToken: "tok",
      calendarId: "primary",
    });

    // Mock global fetch to return 410.
    const origFetch = global.fetch;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 410,
      text: () => Promise.resolve(""),
    } as any);

    try {
      const res = await deleteRowFromGoogleCalendar({
        rowId: "r1",
        personId: "p1",
        origin: "https://example.com",
      });
      expect(res.ok).toBe(true);
    } finally {
      global.fetch = origFetch;
    }
  });
});
