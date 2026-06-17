// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";

import { WorkspaceTour, START_TOUR_EVENT } from "../workspace-tour";

const SEEN_KEY = "ws-tour-v1-seen";
const WELCOME_TEXT = /Welcome to your workspace/i;

describe("WorkspaceTour", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders nothing when the tour has already been seen", () => {
    localStorage.setItem(SEEN_KEY, "1");
    const { container } = render(<WorkspaceTour />);

    expect(screen.queryByText(WELCOME_TEXT)).toBeNull();
    expect(container.innerHTML).toBe("");
  });

  it("shows the welcome card on first run (not seen)", () => {
    render(<WorkspaceTour />);

    expect(screen.getByText(WELCOME_TEXT)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Not now" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Show me/i })).toBeTruthy();
  });

  it("clicking 'Not now' dismisses the welcome and marks it seen", async () => {
    render(<WorkspaceTour />);
    expect(screen.getByText(WELCOME_TEXT)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Not now" }));

    await waitFor(() => expect(screen.queryByText(WELCOME_TEXT)).toBeNull());
    expect(localStorage.getItem(SEEN_KEY)).toBe("1");
  });

  it("clicking the close (X) button dismisses the welcome and marks it seen", async () => {
    render(<WorkspaceTour />);
    expect(screen.getByText(WELCOME_TEXT)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    await waitFor(() => expect(screen.queryByText(WELCOME_TEXT)).toBeNull());
    expect(localStorage.getItem(SEEN_KEY)).toBe("1");
  });

  it("clicking 'Show me' leaves the welcome and enters the running phase", async () => {
    render(<WorkspaceTour />);
    expect(screen.getByText(WELCOME_TEXT)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Show me/i }));

    // jsdom has no [data-tour] targets and getBoundingClientRect is zeroed, so
    // the spotlight may advance/finish immediately. We only assert the welcome
    // card is gone.
    await waitFor(() => expect(screen.queryByText(WELCOME_TEXT)).toBeNull());
  });

  it("re-opens the welcome when START_TOUR_EVENT is dispatched after being seen", async () => {
    localStorage.setItem(SEEN_KEY, "1");
    render(<WorkspaceTour />);

    expect(screen.queryByText(WELCOME_TEXT)).toBeNull();

    act(() => {
      window.dispatchEvent(new Event(START_TOUR_EVENT));
    });

    await waitFor(() => expect(screen.getByText(WELCOME_TEXT)).toBeTruthy());
  });
});
