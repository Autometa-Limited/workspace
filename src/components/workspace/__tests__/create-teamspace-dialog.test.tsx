// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

// CreateTeamspaceDialog renders a themed shadcn Dialog (Radix portals to
// <body>, so content is queried document-wide via screen). It exposes a name
// Input plus Cancel/Create buttons; Create is disabled until the trimmed name
// is non-empty, submit fires onSubmit(trimmedName) + onOpenChange(false), and
// Cancel only closes.

import { CreateTeamspaceDialog } from "../create-teamspace-dialog";

function getCreateButton() {
  return screen.getByRole("button", { name: "Create" }) as HTMLButtonElement;
}

function getInput() {
  return screen.getByPlaceholderText("e.g. Engineering") as HTMLInputElement;
}

describe("CreateTeamspaceDialog", () => {
  it("shows the title and input and disables Create initially when open", () => {
    render(
      <CreateTeamspaceDialog open onOpenChange={vi.fn()} onSubmit={vi.fn()} />,
    );

    expect(screen.getByText("New teamspace")).toBeTruthy();
    expect(getInput()).toBeTruthy();
    expect(getCreateButton().disabled).toBe(true);
  });

  it("enables Create when a name is typed and submits the trimmed name", () => {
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
    expect(onSubmit).toHaveBeenCalledWith("Engineering");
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
    expect(onSubmit).toHaveBeenCalledWith("Design");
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
});
