// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";

// EmbedSafeMenu is the focus-safe dropdown used by the inline-database embed's
// column-header menu. Inside the BlockNote/ProseMirror editor, a Radix menu
// would grab focus on open, blur the editor, scroll the page to the top and
// remount the embed — so the menu never opened. EmbedSafeMenu instead opens on
// click and its trigger calls preventDefault on pointer/mouse-down so focus
// never leaves the editor. These tests pin that behaviour.

import {
  EmbedSafeMenu,
  EmbedSafeMenuItem,
  EmbedSafeMenuSeparator,
  EmbedSafeSubMenu,
} from "../embed-safe-menu";

function renderMenu(onSelect = vi.fn()) {
  render(
    <EmbedSafeMenu trigger={<button>Status</button>}>
      <EmbedSafeMenuItem onSelect={onSelect}>Rename</EmbedSafeMenuItem>
      <EmbedSafeMenuSeparator />
      <EmbedSafeSubMenu label="Change type">
        <EmbedSafeMenuItem>Number</EmbedSafeMenuItem>
      </EmbedSafeSubMenu>
      <EmbedSafeMenuItem onSelect={vi.fn()} closeOnSelect={false}>
        Keep open
      </EmbedSafeMenuItem>
    </EmbedSafeMenu>,
  );
  return { onSelect };
}

describe("EmbedSafeMenu", () => {
  beforeEach(() => vi.clearAllMocks());

  it("is closed until the trigger is clicked, then opens in place", () => {
    renderMenu();
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(screen.getByText("Status"));

    expect(screen.getByRole("menu")).toBeTruthy();
    expect(screen.getByText("Rename")).toBeTruthy();
  });

  it("trigger prevents the pointer/mouse-down default (no focus-steal scroll)", () => {
    renderMenu();
    const trigger = screen.getByText("Status");
    // fireEvent returns false when the event's default was prevented.
    expect(fireEvent.mouseDown(trigger)).toBe(false);
    expect(fireEvent.pointerDown(trigger)).toBe(false);
  });

  it("runs an item's onSelect and closes by default", () => {
    const { onSelect } = renderMenu();
    fireEvent.click(screen.getByText("Status"));

    fireEvent.click(screen.getByText("Rename"));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("keeps the menu open for a closeOnSelect={false} item", () => {
    renderMenu();
    fireEvent.click(screen.getByText("Status"));

    fireEvent.click(screen.getByText("Keep open"));

    expect(screen.getByRole("menu")).toBeTruthy();
  });

  it("closes on Escape and on an outside pointerdown", () => {
    renderMenu();

    fireEvent.click(screen.getByText("Status"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(screen.getByText("Status"));
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("expands a submenu inline only after its label is clicked", () => {
    renderMenu();
    fireEvent.click(screen.getByText("Status"));

    const menu = screen.getByRole("menu");
    expect(within(menu).queryByText("Number")).toBeNull();

    fireEvent.click(within(menu).getByText("Change type"));
    expect(within(menu).getByText("Number")).toBeTruthy();
  });
});
