// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";

// Regression coverage for the inline-database card "…" menu fix.
//
// Inside the page's BlockNote editor, the card menu used to be a Radix
// DropdownMenu. Radix portals its content to <body> and focuses it on open,
// which made the browser scroll-reveal the embed top ("jump to the top of the
// pipeline") — the menu moved mid-click so Delete landed on the editor and
// nothing deleted. The fix replaces it with a plain absolutely-positioned
// inline menu whose trigger calls onMouseDown→preventDefault (focus never
// leaves the editor → nothing to scroll to). These tests pin that behaviour:
// the menu opens in place, the dots button prevents the mousedown default,
// and Delete actually archives + optimistically removes the card.

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));

const archivePage = vi.fn().mockResolvedValue(true);
const createDatabaseRow = vi.fn().mockResolvedValue({ id: "new-row", title: "New Page" });
vi.mock("@/lib/actions/workspace", () => ({
  archivePage: (...a: unknown[]) => archivePage(...a),
  createDatabaseRow: (...a: unknown[]) => createDatabaseRow(...a),
  createDatabaseRowFromTemplate: vi.fn().mockResolvedValue(null),
  updateRowValue: vi.fn().mockResolvedValue(undefined),
  applySubpageTemplates: vi.fn().mockResolvedValue(undefined),
  updateDatabaseProperty: vi.fn().mockResolvedValue(undefined),
  updatePageTitle: vi.fn().mockResolvedValue(undefined),
}));

import { DatabaseBoardView } from "../database-board-view";
import type {
  DatabaseProperty,
  DatabaseView,
  WorkspacePage,
} from "@/lib/actions/workspace";

const statusProp = {
  id: "prop-status",
  name: "Status",
  type: "status",
  options: { options: [{ label: "Todo", color: "blue" }] },
} as unknown as DatabaseProperty;

const rows = [
  { id: "row-1", title: "First card", icon: null },
  { id: "row-2", title: "Second card", icon: null },
] as unknown as WorkspacePage[];

const view = { id: "view-1", config: {} } as unknown as DatabaseView;

function renderBoard() {
  return render(
    <DatabaseBoardView
      databaseId="db-1"
      properties={[statusProp]}
      rows={rows}
      values={{
        "row-1": { "prop-status": "Todo" },
        "row-2": { "prop-status": "Todo" },
      }}
      view={view}
      orgSlug="acme"
      templates={[]}
    />,
  );
}

describe("DatabaseBoardView — inline card menu", () => {
  beforeEach(() => vi.clearAllMocks());

  it("opens an inline menu (not a portal) when the dots button is clicked", () => {
    renderBoard();
    expect(screen.queryByRole("menu")).toBeNull();

    const card = screen.getByText("First card").closest("div")!;
    const dots = within(card.parentElement as HTMLElement).getByLabelText(
      "Card options",
    );
    fireEvent.click(dots);

    const menu = screen.getByRole("menu");
    expect(menu).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: /delete/i })).toBeTruthy();
  });

  it("dots button prevents the mousedown default (no focus-steal scroll)", () => {
    renderBoard();
    const dots = screen.getAllByLabelText("Card options")[0];
    // fireEvent returns false when the event was cancelled (preventDefault).
    const notCancelled = fireEvent.mouseDown(dots);
    expect(notCancelled).toBe(false);
  });

  it("Delete archives the row and removes the card optimistically", async () => {
    renderBoard();
    const dots = screen.getAllByLabelText("Card options")[0];
    fireEvent.click(dots);
    fireEvent.click(screen.getByRole("menuitem", { name: /delete/i }));

    expect(archivePage).toHaveBeenCalledWith("row-1");
    // Optimistic hide is synchronous — the card is gone before the await.
    await waitFor(() => expect(screen.queryByText("First card")).toBeNull());
    // The sibling card is untouched.
    expect(screen.getByText("Second card")).toBeTruthy();
  });
});

describe("DatabaseBoardView — '+ New page' footer", () => {
  beforeEach(() => vi.clearAllMocks());

  it("navigates to the new page immediately on click (no pause)", async () => {
    renderBoard();
    // The column-header "+" button also carries the accessible name "New
    // page" (via title), so target the footer button by its visible text.
    const newPageBtn = screen.getByText("New page").closest("button")!;
    fireEvent.click(newPageBtn);

    // Navigation fires synchronously on click — the insert runs in the
    // background — so the user is never left staring at a frozen footer.
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][0]).toContain("/workspace/");
    await waitFor(() => expect(createDatabaseRow).toHaveBeenCalled());
  });
});
