// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// WorkspaceSearchDialog renders a themed shadcn Dialog (Radix portals to
// <body>, so content is queried document-wide via screen). It has a search
// Input, a relevance/last-edited sort toggle button, and a results list. The
// search over searchWorkspace(orgId, query) is debounced ~250ms and only runs
// for trimmed queries of >= 2 chars; otherwise it shows a hint. Each row shows
// the page title, snippet, and a meta line "Edited <ago> · <name>" where the
// name resolves last_edited_by (a person uuid) through getWorkspaceOrgPeople().
// Clicking a row calls router.push(...) and onOpenChange(false).

// --- mocks --------------------------------------------------------------
// next/navigation router — we only assert push is called.
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

// The two workspace server actions the dialog calls. We re-export the type so
// the component's `import { ..., type WorkspaceSearchResult }` still resolves.
const searchWorkspace = vi.fn();
const getWorkspaceOrgPeople = vi.fn();
vi.mock("@/lib/actions/workspace", () => ({
  searchWorkspace: (...args: unknown[]) => searchWorkspace(...args),
  getWorkspaceOrgPeople: (...args: unknown[]) => getWorkspaceOrgPeople(...args),
}));

import { WorkspaceSearchDialog } from "../workspace-search-dialog";

const ORG_ID = "org-123";
const ORG_SLUG = "acme";

// Two people that map the last_edited_by uuids in RESULTS to display names.
const PEOPLE = [
  { id: "u-ada", name: "Ada Lovelace", email: "ada@x.com", avatar_url: null },
  { id: "u-alan", name: "Alan Turing", email: "alan@x.com", avatar_url: null },
];

// Relevance order (the array order the server returns) deliberately DIFFERS
// from the updated_at-descending order, so switching the sort visibly reorders
// the rows:
//   relevance order : Alpha (old)  , Beta (newest)
//   last-edited desc: Beta (newest), Alpha (old)
const RESULTS = [
  {
    result_type: "page" as const,
    page_id: "page-alpha",
    page_title: "Alpha Page",
    page_icon: null,
    page_type: "page",
    snippet: "alpha snippet text",
    teamspace_id: null,
    updated_at: "2026-01-01T00:00:00.000Z", // older
    last_edited_by: "u-ada",
  },
  {
    result_type: "page" as const,
    page_id: "page-beta",
    page_title: "Beta Page",
    page_icon: null,
    page_type: "page",
    snippet: "beta snippet text",
    teamspace_id: null,
    updated_at: "2026-06-01T00:00:00.000Z", // newer
    last_edited_by: "u-alan",
  },
];

function getInput() {
  return screen.getByPlaceholderText(
    "Search pages by title or content…",
  ) as HTMLInputElement;
}

function renderDialog(props?: Partial<React.ComponentProps<typeof WorkspaceSearchDialog>>) {
  const onOpenChange = vi.fn();
  render(
    <WorkspaceSearchDialog
      open
      onOpenChange={onOpenChange}
      orgId={ORG_ID}
      orgSlug={ORG_SLUG}
      {...props}
    />,
  );
  return { onOpenChange };
}

beforeEach(() => {
  push.mockReset();
  searchWorkspace.mockReset();
  getWorkspaceOrgPeople.mockReset();
  searchWorkspace.mockResolvedValue(RESULTS);
  getWorkspaceOrgPeople.mockResolvedValue(PEOPLE);
});

describe("WorkspaceSearchDialog", () => {
  it("shows the hint and does not search for short/empty queries", async () => {
    renderDialog();

    // Initial empty state: the hint is shown, no search yet.
    expect(
      screen.getByText("Type at least 2 characters to search your pages."),
    ).toBeTruthy();

    // A single character is still under the 2-char minimum.
    fireEvent.change(getInput(), { target: { value: "a" } });

    // Give the debounce window a chance to (not) fire.
    await new Promise((r) => setTimeout(r, 350));

    expect(searchWorkspace).not.toHaveBeenCalled();
    expect(
      screen.getByText("Type at least 2 characters to search your pages."),
    ).toBeTruthy();
  });

  it("searches once query is >= 2 chars and renders title + snippet rows", async () => {
    renderDialog();

    fireEvent.change(getInput(), { target: { value: "page" } });

    // Debounced search resolves into rows.
    await waitFor(
      () => {
        expect(searchWorkspace).toHaveBeenCalledWith(ORG_ID, "page");
        expect(screen.getByText("Alpha Page")).toBeTruthy();
      },
      { timeout: 2000 },
    );

    expect(screen.getByText("Beta Page")).toBeTruthy();
    // Snippets render too.
    expect(screen.getByText("alpha snippet text")).toBeTruthy();
    expect(screen.getByText("beta snippet text")).toBeTruthy();
  });

  it("resolves last_edited_by uuids to people names, not raw ids", async () => {
    renderDialog();

    fireEvent.change(getInput(), { target: { value: "page" } });

    await waitFor(
      () => {
        expect(screen.getByText("Alpha Page")).toBeTruthy();
      },
      { timeout: 2000 },
    );

    // The meta line is "Edited <ago> · <name>" — assert the resolved names show
    // and the raw uuids do not.
    await waitFor(() => {
      expect(screen.getByText(/Ada Lovelace/)).toBeTruthy();
      expect(screen.getByText(/Alan Turing/)).toBeTruthy();
    });

    expect(screen.queryByText(/u-ada/)).toBeNull();
    expect(screen.queryByText(/u-alan/)).toBeNull();
  });

  it("'Last edited' sort reorders rows by updated_at desc vs relevance order", async () => {
    renderDialog();

    fireEvent.change(getInput(), { target: { value: "page" } });

    await waitFor(
      () => {
        expect(screen.getByText("Alpha Page")).toBeTruthy();
      },
      { timeout: 2000 },
    );

    // Helper: read the visible title order out of the DOM.
    const titleOrder = () =>
      Array.from(document.querySelectorAll("button"))
        .map((b) => b.textContent || "")
        .filter((t) => t.includes("Page"))
        .map((t) => (t.includes("Alpha") ? "Alpha" : "Beta"));

    // Relevance (server) order: Alpha then Beta.
    expect(titleOrder()).toEqual(["Alpha", "Beta"]);

    // Toggle to "Last edited".
    fireEvent.click(
      screen.getByRole("button", { name: /Relevance/ }),
    );

    // Now sorted by updated_at desc: Beta (newer) then Alpha (older).
    await waitFor(() => {
      expect(titleOrder()).toEqual(["Beta", "Alpha"]);
    });

    // The toggle label flipped.
    expect(screen.getByRole("button", { name: /Last edited/ })).toBeTruthy();
  });

  it("shows the empty state when the query matches nothing", async () => {
    searchWorkspace.mockResolvedValue([]);
    renderDialog();

    fireEvent.change(getInput(), { target: { value: "zzz" } });

    await waitFor(
      () => {
        expect(searchWorkspace).toHaveBeenCalledWith(ORG_ID, "zzz");
        expect(screen.getByText("No pages found.")).toBeTruthy();
      },
      { timeout: 2000 },
    );
  });

  it("clicking a result pushes the page route and closes the dialog", async () => {
    const { onOpenChange } = renderDialog();

    fireEvent.change(getInput(), { target: { value: "page" } });

    await waitFor(
      () => {
        expect(screen.getByText("Alpha Page")).toBeTruthy();
      },
      { timeout: 2000 },
    );

    fireEvent.click(screen.getByText("Alpha Page"));

    // buildPageSlug => "alpha-page-" + compact(page_id). page_id has no dashes
    // here so it passes through unchanged.
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/workspace/alpha-page-pagealpha");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
