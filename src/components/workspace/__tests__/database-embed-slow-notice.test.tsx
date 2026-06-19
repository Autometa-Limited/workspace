// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

// Regression coverage for the inline-database "stuck skeleton" fix.
// On a cold serverless/DB start the embed's fetches can hang for 10s+; the
// renderer used to sit on an INDEFINITE pulsing skeleton (reads as "broken,
// can't edit"). DatabaseEmbedRenderer now swaps the skeleton for a
// "Taking longer than usual… [Retry]" notice after a threshold, and Retry
// re-runs the fetch. We hang the fetches, use a tiny threshold, and assert
// the notice appears and Retry re-fetches.

// Hang every data fetch so the embed stays in its loading state.
const never = (..._a: unknown[]) => new Promise<never>(() => {});
const getWorkspacePage = vi.fn(never);
const getDatabaseProperties = vi.fn(never);
// Embed now bounds its first paint via getDatabaseRowsFirstPage and streams
// the rest via getDatabaseRowsPage; hang the first-page fetch so the embed
// stays in its loading state for the slow-notice assertion.
const getDatabaseRowsFirstPage = vi.fn(never);
const getDatabaseRowsPage = vi.fn(never);
const getDatabaseViews = vi.fn(never);
const getDatabaseTemplates = vi.fn(never);

vi.mock("@/lib/actions/workspace", () => ({
  getWorkspacePage: (...a: unknown[]) => getWorkspacePage(...a),
  getDatabaseProperties: (...a: unknown[]) => getDatabaseProperties(...a),
  getDatabaseRowsFirstPage: (...a: unknown[]) => getDatabaseRowsFirstPage(...a),
  getDatabaseRowsPage: (...a: unknown[]) => getDatabaseRowsPage(...a),
  getDatabaseViews: (...a: unknown[]) => getDatabaseViews(...a),
  getDatabaseTemplates: (...a: unknown[]) => getDatabaseTemplates(...a),
}));

// Cold path: no IDB cache hit.
vi.mock("@/lib/cache/idb", () => ({
  cacheGet: vi.fn().mockResolvedValue(null),
  cacheSet: vi.fn().mockResolvedValue(undefined),
}));

// Keep the heavy sibling modules out of the unit graph — the renderer
// lazy-imports the view components and statically imports the filters shell.
vi.mock("../database-table-view", () => ({ DatabaseTableView: () => null }));
vi.mock("../database-board-view", () => ({ DatabaseBoardView: () => null }));
vi.mock("../database-calendar-view", () => ({ DatabaseCalendarView: () => null }));
vi.mock("../workspace-page-client", () => ({
  DatabaseViewWithFilters: () => null,
}));
vi.mock("next/link", () => ({
  default: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));

import {
  DatabaseEmbedRenderer,
  DatabaseEmbedContext,
} from "../database-embed-block";

function renderEmbed() {
  return render(
    <DatabaseEmbedContext.Provider value={{ orgSlug: "acme", orgId: "org-1" }}>
      {/* tiny threshold so we don't wait the real 7s */}
      <DatabaseEmbedRenderer databaseId="db-1" slowThresholdMs={30} />
    </DatabaseEmbedContext.Provider>,
  );
}

describe("DatabaseEmbedRenderer — slow-load notice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("replaces the stuck skeleton with a Retry notice past the threshold", async () => {
    renderEmbed();
    await waitFor(
      () => expect(screen.getByTestId("db-embed-slow-notice")).toBeTruthy(),
      { timeout: 2000 },
    );
    expect(screen.getByTestId("db-embed-retry")).toBeTruthy();
    expect(screen.getByText(/taking longer than usual/i)).toBeTruthy();
  });

  it("Retry re-runs the data fetch", async () => {
    renderEmbed();
    await waitFor(() => expect(screen.getByTestId("db-embed-retry")).toBeTruthy(), {
      timeout: 2000,
    });
    const callsBefore = getWorkspacePage.mock.calls.length;
    fireEvent.click(screen.getByTestId("db-embed-retry"));
    await waitFor(
      () => expect(getWorkspacePage.mock.calls.length).toBeGreaterThan(callsBefore),
      { timeout: 2000 },
    );
  });

  it("passes orgId from context into getWorkspacePage (skips org re-resolution)", async () => {
    renderEmbed();
    await waitFor(() => expect(getWorkspacePage).toHaveBeenCalled(), {
      timeout: 2000,
    });
    expect(getWorkspacePage).toHaveBeenCalledWith("db-1", "org-1");
  });
});
