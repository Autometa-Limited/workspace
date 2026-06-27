// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import type { WorkspacePage, DatabaseProperty, DatabaseView } from "@/lib/actions/workspace";

// Regression coverage for the calendar day-cell "+" button. It used to be a
// no-op placeholder ("coming soon") — clicking it added nothing, so the BD
// team couldn't create tickets/events from the calendar. It now creates a row
// dated to the clicked day and opens it. This pins BOTH the correctness (the
// date property is pre-set to the clicked day, in the picker's ISO shape) AND
// the round-trip shape (ONE createDatabaseRow call, then a navigate).

const createDatabaseRow = vi.fn(async (_dbId: string, _title: string) => ({
  id: "new-row",
  title: "New Page",
}));

vi.mock("@/lib/actions/workspace", () => ({
  createDatabaseProperty: vi.fn(),
  createDatabaseRow: (...a: unknown[]) =>
    createDatabaseRow(...(a as [string, string])),
}));

vi.mock("@/lib/actions/google-calendar", () => ({
  // Not connected on mount — keeps the toolbar in its simplest state and
  // avoids the auto-sync effect firing during the test.
  getMyGoogleCalendarStatus: vi.fn(async () => ({ connected: false })),
  syncDatabaseToMyGoogleCalendar: vi.fn(async () => ({ connected: false })),
}));

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

import { DatabaseCalendarView } from "../database-calendar-view";

const titleProp: DatabaseProperty = {
  id: "p-title",
  name: "Name",
  type: "title",
} as DatabaseProperty;
const dateProp: DatabaseProperty = {
  id: "p-date",
  name: "Date",
  type: "date",
} as DatabaseProperty;

const view: DatabaseView = {
  id: "v-1",
  name: "Calendar",
  type: "calendar",
  config: {},
} as unknown as DatabaseView;

describe("DatabaseCalendarView — add event on a day", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a row dated to the clicked day (picker ISO shape) and opens it", async () => {
    render(
      <DatabaseCalendarView
        properties={[titleProp, dateProp]}
        rows={[]}
        values={{}}
        view={view}
        orgSlug="acme"
        databaseId="db-1"
      />,
    );

    // Wait for the mount status check to settle so the grid is stable.
    await waitFor(() => expect(screen.getByText("Today")).toBeTruthy());

    // Day "15" of the displayed (current) month is unambiguous — padding days
    // never reach 15, and day 1 renders as "Mon 1"-style text, not "15".
    const dayCell = screen
      .getByText("15")
      .closest('[class~="group/cell"]') as HTMLElement;
    expect(dayCell).toBeTruthy();
    const addBtn = dayCell.querySelector("button") as HTMLButtonElement;
    fireEvent.click(addBtn);

    await waitFor(() => expect(createDatabaseRow).toHaveBeenCalledTimes(1));

    const [dbId, title, initialValues] = createDatabaseRow.mock
      .calls[0] as unknown as [string, string, { propertyId: string; value: unknown }[]];
    expect(dbId).toBe("db-1");
    expect(title).toBe("");
    // Exactly one initial value: the date property, set to the clicked day in
    // the picker's UTC-midnight ISO shape.
    expect(initialValues).toHaveLength(1);
    expect(initialValues[0].propertyId).toBe("p-date");

    const now = new Date();
    const expectedKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-15`;
    expect(initialValues[0].value).toBe(`${expectedKey}T00:00:00Z`);

    // ...and we navigate to the freshly created row.
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
  });

  it("renders no per-cell add button on a preview stub (no databaseId)", async () => {
    render(
      <DatabaseCalendarView
        properties={[titleProp, dateProp]}
        rows={[]}
        values={{}}
        view={view}
        orgSlug="acme"
      />,
    );

    await waitFor(() => expect(screen.getByText("Today")).toBeTruthy());

    const dayCell = screen
      .getByText("15")
      .closest('[class~="group/cell"]') as HTMLElement;
    // No create affordance when there's no real database behind the view.
    expect(dayCell.querySelector("button")).toBeNull();
  });
});
