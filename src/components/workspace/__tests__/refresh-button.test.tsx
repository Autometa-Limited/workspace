// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// RefreshButton runs the supplied onRefresh inside a React transition, spins
// the icon and disables itself while the refresh is pending, then re-enables
// once the promise settles.

import { RefreshButton } from "@/components/ui/refresh-button";

describe("RefreshButton", () => {
  it("renders the default label and is enabled at rest", () => {
    render(<RefreshButton onRefresh={vi.fn()} />);
    const btn = screen.getByRole("button", { name: "Refresh" });
    expect(btn).toBeTruthy();
    expect((btn as HTMLButtonElement).disabled).toBe(false);
  });

  it("uses a custom label for both text and aria-label", () => {
    render(<RefreshButton onRefresh={vi.fn()} label="Reload list" />);
    expect(screen.getByRole("button", { name: "Reload list" })).toBeTruthy();
  });

  it("fires onRefresh when clicked", async () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined);
    render(<RefreshButton onRefresh={onRefresh} />);

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
  });

  it("disables the button and spins the icon while the refresh is pending", async () => {
    // A refresh that stays pending until we resolve it lets us observe the
    // in-flight (disabled + spinning) state deterministically.
    let resolve!: () => void;
    const onRefresh = vi.fn(
      () =>
        new Promise<void>((r) => {
          resolve = r;
        }),
    );
    render(<RefreshButton onRefresh={onRefresh} />);
    const btn = screen.getByRole("button", { name: "Refresh" });

    fireEvent.click(btn);

    // While pending: button disabled and the icon carries the spin class.
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(true));
    expect(btn.querySelector(".animate-spin")).toBeTruthy();

    // Resolve the refresh → button re-enables, spinner stops.
    resolve();
    await waitFor(() =>
      expect((btn as HTMLButtonElement).disabled).toBe(false),
    );
    expect(btn.querySelector(".animate-spin")).toBeNull();
  });
});
