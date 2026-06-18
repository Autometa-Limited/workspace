// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// CreateTeamspaceDialog renders a themed shadcn Dialog (Radix portals to
// <body>, so content is queried document-wide via screen). It exposes a name
// Input, a Visibility select (Public/Private/Members), and Cancel/Create
// buttons. Create is disabled until the trimmed name is non-empty. Submit
// fires onSubmit({ name, icon, visibility, memberIds }) + onOpenChange(false),
// where icon is null unless one was picked; and
// Cancel only closes. When "Members" is chosen a people picker appears, fed by
// getWorkspaceOrgPeople().

// --- mocks --------------------------------------------------------------
// The org-people fetch the component lazily calls when the picker opens.
const getWorkspaceOrgPeople = vi.fn();
vi.mock("@/lib/actions/workspace", () => ({
  getWorkspaceOrgPeople: (...args: unknown[]) => getWorkspaceOrgPeople(...args),
}));

// Radix Select doesn't drive cleanly under jsdom (it needs pointer-capture /
// scrollIntoView APIs jsdom lacks). Swap it for a native <select> shim that
// preserves the same exported names + the onValueChange contract so the test
// can change visibility with a plain fireEvent.change.
vi.mock("@/components/ui/select", () => {
  const React = require("react");
  const ValueContext = React.createContext<string | undefined>(undefined);
  return {
    Select: ({ value, onValueChange, children }: any) =>
      React.createElement(
        ValueContext.Provider,
        { value },
        React.createElement(
          "select",
          {
            "data-testid": "visibility-select",
            value,
            onChange: (e: any) => onValueChange?.(e.target.value),
          },
          children,
        ),
      ),
    SelectTrigger: () => null,
    SelectValue: () => null,
    SelectContent: ({ children }: any) => children,
    SelectItem: ({ value, children }: any) =>
      React.createElement("option", { value }, children),
  };
});

import { CreateTeamspaceDialog } from "../create-teamspace-dialog";

const PEOPLE = [
  { id: "p1", name: "Ada Lovelace", email: "ada@x.com", avatar_url: null },
  { id: "p2", name: "Alan Turing", email: "alan@x.com", avatar_url: null },
];

function getCreateButton() {
  return screen.getByRole("button", { name: "Create" }) as HTMLButtonElement;
}

function getInput() {
  return screen.getByPlaceholderText("e.g. Engineering") as HTMLInputElement;
}

function getVisibilitySelect() {
  return screen.getByTestId("visibility-select") as HTMLSelectElement;
}

beforeEach(() => {
  getWorkspaceOrgPeople.mockReset();
  getWorkspaceOrgPeople.mockResolvedValue(PEOPLE);
});

describe("CreateTeamspaceDialog", () => {
  it("shows the title and input and disables Create initially when open", () => {
    render(
      <CreateTeamspaceDialog open onOpenChange={vi.fn()} onSubmit={vi.fn()} />,
    );

    expect(screen.getByText("New teamspace")).toBeTruthy();
    expect(getInput()).toBeTruthy();
    expect(getCreateButton().disabled).toBe(true);
  });

  it("enables Create when a name is typed and submits the trimmed name (public)", () => {
    const onSubmit = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <CreateTeamspaceDialog
        open
        onOpenChange={onOpenChange}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.change(getInput(), { target: { value: "  Engineering  " } });

    const createBtn = getCreateButton();
    expect(createBtn.disabled).toBe(false);

    fireEvent.click(createBtn);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Engineering",
      icon: null,
      visibility: "public",
      memberIds: [],
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("submits when Enter is pressed in the input", () => {
    const onSubmit = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <CreateTeamspaceDialog
        open
        onOpenChange={onOpenChange}
        onSubmit={onSubmit}
      />,
    );

    const input = getInput();
    fireEvent.change(input, { target: { value: "Design" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Design",
      icon: null,
      visibility: "public",
      memberIds: [],
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("closes without submitting when Cancel is clicked", () => {
    const onSubmit = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <CreateTeamspaceDialog
        open
        onOpenChange={onOpenChange}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.change(getInput(), { target: { value: "Ops" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("keeps Create disabled and does not submit for whitespace-only input", () => {
    const onSubmit = vi.fn();
    render(
      <CreateTeamspaceDialog open onOpenChange={vi.fn()} onSubmit={onSubmit} />,
    );

    const input = getInput();
    fireEvent.change(input, { target: { value: "   " } });

    expect(getCreateButton().disabled).toBe(true);

    // Pressing Enter on whitespace-only must not submit either.
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  // --- new visibility + members behaviour -------------------------------

  it("does not show the people picker for non-members visibility", () => {
    render(
      <CreateTeamspaceDialog open onOpenChange={vi.fn()} onSubmit={vi.fn()} />,
    );

    // No "Members" section / picker while visibility is the default 'public'.
    expect(screen.queryByText("Ada Lovelace")).toBeNull();
    expect(getWorkspaceOrgPeople).not.toHaveBeenCalled();

    // Switching to 'private' still shows no picker.
    fireEvent.change(getVisibilitySelect(), { target: { value: "private" } });
    expect(screen.queryByText("Ada Lovelace")).toBeNull();
    expect(getWorkspaceOrgPeople).not.toHaveBeenCalled();
  });

  it("loads org people and shows the picker when Members is chosen", async () => {
    render(
      <CreateTeamspaceDialog open onOpenChange={vi.fn()} onSubmit={vi.fn()} />,
    );

    fireEvent.change(getVisibilitySelect(), { target: { value: "members" } });

    expect(getWorkspaceOrgPeople).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Ada Lovelace")).toBeTruthy();
    expect(screen.getByText("Alan Turing")).toBeTruthy();
  });

  it("submits selected members with visibility 'members'", async () => {
    const onSubmit = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <CreateTeamspaceDialog
        open
        onOpenChange={onOpenChange}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.change(getInput(), { target: { value: "Secret Squad" } });
    fireEvent.change(getVisibilitySelect(), { target: { value: "members" } });

    await screen.findByText("Ada Lovelace");

    // Pick Ada only.
    fireEvent.click(screen.getByText("Ada Lovelace"));

    fireEvent.click(getCreateButton());

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Secret Squad",
      icon: null,
      visibility: "members",
      memberIds: ["p1"],
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("toggles a member off when clicked twice", async () => {
    const onSubmit = vi.fn();
    render(
      <CreateTeamspaceDialog open onOpenChange={vi.fn()} onSubmit={onSubmit} />,
    );

    fireEvent.change(getInput(), { target: { value: "Squad" } });
    fireEvent.change(getVisibilitySelect(), { target: { value: "members" } });
    await screen.findByText("Alan Turing");

    const turing = screen.getByText("Alan Turing");
    fireEvent.click(turing); // select
    fireEvent.click(turing); // deselect

    fireEvent.click(getCreateButton());

    expect(onSubmit).toHaveBeenCalledWith({
      name: "Squad",
      icon: null,
      visibility: "members",
      memberIds: [],
    });
  });
});
