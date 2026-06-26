// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import type { WorkspacePage, DatabaseProperty } from "@/lib/actions/workspace";

// Regression coverage for the relation-cell "..." bug + its round-trip shape.
// Relation cells hold related-row IDs; their titles live in another database
// and aren't in `values`. The paginated row loaders don't pre-supply
// `relatedRowTitles`, so the table used to render "..." / an 8-char id slice.
// DatabaseTableView now resolves the unknown ids itself — and it MUST do so in
// ONE batched getRelatedRowTitles call for the whole table, never per-cell.

const getRelatedRowTitles = vi.fn(async (ids: string[]) => {
  const map: Record<string, string> = {};
  for (const id of ids) map[id] = { "id-a": "Alpha", "id-b": "Beta", "id-c": "Gamma" }[id] ?? id;
  return map;
});

// All runtime exports DatabaseTableView imports must exist on the mock or the
// import throws. Only getRelatedRowTitles carries behaviour; the rest are inert.
vi.mock("@/lib/actions/workspace", () => ({
  updateDatabaseRowPosition: vi.fn(),
  createDatabaseRow: vi.fn(),
  createDatabaseRowFromTemplate: vi.fn(),
  createDatabaseProperty: vi.fn(),
  updateDatabaseProperty: vi.fn(),
  deleteDatabaseProperty: vi.fn(),
  deleteRow: vi.fn(),
  getAvailableDatabases: vi.fn(async () => []),
  getDatabaseProperties: vi.fn(async () => []),
  updateRowValue: vi.fn(),
  updateDatabaseView: vi.fn(),
  getRelatedDatabaseRows: vi.fn(async () => []),
  getRelatedRowTitles: (...a: [string[]]) => getRelatedRowTitles(...a),
  getAllWorkspacePagesFlat: vi.fn(async () => []),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    channel: () => ({ on: () => ({ subscribe: () => ({}) }), subscribe: () => ({}) }),
    removeChannel: vi.fn(),
  }),
}));

import { DatabaseTableView } from "../database-table-view";

const titleProp: DatabaseProperty = {
  id: "p-title",
  name: "Name",
  type: "title",
} as DatabaseProperty;
const relProp: DatabaseProperty = {
  id: "p-rel",
  name: "Linked",
  type: "relation",
  options: { database_id: "other-db" },
} as DatabaseProperty;

function row(id: string, title: string): WorkspacePage {
  return {
    id,
    org_id: "org-1",
    title,
    icon: null,
    cover_url: null,
    parent_id: "db-1",
    teamspace_id: null,
    page_type: "database_row",
    created_by: null,
    position: 1000,
    is_archived: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  } as WorkspacePage;
}

describe("DatabaseTableView — relation title resolution", () => {
  beforeEach(() => vi.clearAllMocks());

  it("resolves unknown relation titles in ONE batched call (deduped ids), not per-cell", async () => {
    // Two rows, four relation references across them, id-b shared → 3 unique.
    const values = {
      "row-1": { "p-rel": ["id-a", "id-b"] },
      "row-2": { "p-rel": ["id-b", "id-c"] },
    };

    render(
      <DatabaseTableView
        databaseId="db-1"
        properties={[titleProp, relProp]}
        rows={[row("row-1", "Row 1"), row("row-2", "Row 2")]}
        values={values}
        orgSlug="acme"
        orgId="org-1"
      />,
    );

    // The resolved titles appear (not "..." / an id slice). id-b is shared by
    // both rows, so "Beta" renders twice.
    await waitFor(() => expect(screen.getByText("Alpha")).toBeTruthy());
    expect(screen.getAllByText("Beta")).toHaveLength(2);
    expect(screen.getByText("Gamma")).toBeTruthy();

    // Perf guarantee: exactly ONE round-trip for the whole table...
    expect(getRelatedRowTitles).toHaveBeenCalledTimes(1);
    // ...carrying the deduped set of ids.
    const ids = [...(getRelatedRowTitles.mock.calls[0][0] as string[])].sort();
    expect(ids).toEqual(["id-a", "id-b", "id-c"]);
  });

  it("makes no relation round-trip when there are no relation properties", async () => {
    render(
      <DatabaseTableView
        databaseId="db-1"
        properties={[titleProp]}
        rows={[row("row-1", "Row 1")]}
        values={{ "row-1": {} }}
        orgSlug="acme"
        orgId="org-1"
      />,
    );

    await waitFor(() => expect(screen.getByText("Row 1")).toBeTruthy());
    expect(getRelatedRowTitles).not.toHaveBeenCalled();
  });
});
