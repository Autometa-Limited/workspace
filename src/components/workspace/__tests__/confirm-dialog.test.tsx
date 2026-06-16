// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { useState } from "react";

// ConfirmProvider mounts a single themed AlertDialog; useConfirm() returns an
// async confirm(opts) that opens it and resolves true on the action button,
// false on Cancel/overlay/Escape. Radix AlertDialog portals to <body>, so the
// dialog content is found via screen (document-wide) queries.

import { ConfirmProvider, useConfirm } from "../confirm-dialog";

// Harness: a button that runs confirm() and records the resolved boolean so
// the test can assert how the promise settled.
function Harness() {
  const confirm = useConfirm();
  const [result, setResult] = useState<string>("idle");

  return (
    <>
      <button
        onClick={async () => {
          const ok = await confirm({ title: "Delete?", destructive: true });
          setResult(ok ? "true" : "false");
        }}
      >
        Trigger
      </button>
      <span data-testid="result">{result}</span>
    </>
  );
}

function renderHarness() {
  return render(
    <ConfirmProvider>
      <Harness />
    </ConfirmProvider>,
  );
}

describe("ConfirmProvider / useConfirm", () => {
  it("opens the dialog with the given title after the trigger", async () => {
    renderHarness();
    expect(screen.queryByText("Delete?")).toBeNull();

    fireEvent.click(screen.getByText("Trigger"));

    expect(await screen.findByText("Delete?")).toBeTruthy();
  });

  it("resolves the promise to true when the Confirm action is clicked", async () => {
    renderHarness();
    fireEvent.click(screen.getByText("Trigger"));
    await screen.findByText("Delete?");

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() =>
      expect(screen.getByTestId("result").textContent).toBe("true"),
    );
  });

  it("resolves the promise to false when Cancel is clicked", async () => {
    renderHarness();
    fireEvent.click(screen.getByText("Trigger"));
    await screen.findByText("Delete?");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    await waitFor(() =>
      expect(screen.getByTestId("result").textContent).toBe("false"),
    );
  });

  it("throws when useConfirm is used outside a ConfirmProvider", () => {
    function Orphan() {
      useConfirm();
      return null;
    }
    expect(() => render(<Orphan />)).toThrow(
      /useConfirm must be used within a ConfirmProvider/,
    );
  });
});
