// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

// ProgressPill shows a present-tense label, a computed percentage and a
// done/total count for a long-running batch op. The percentage is derived
// as round(done/total*100), guarding against a divide-by-zero when total is 0.

import { ProgressPill } from "@/components/ui/progress-pill";

describe("ProgressPill", () => {
  it("renders the label, computed percentage and done/total count", () => {
    render(<ProgressPill label="Deleting" done={42} total={100} />);

    // The visible text is "Deleting… 42% (42/100)" — split across spans,
    // so assert the parts rather than one exact string.
    expect(screen.getByText(/Deleting/)).toBeTruthy();
    expect(screen.getByText(/42%/)).toBeTruthy();
    expect(screen.getByText("(42/100)")).toBeTruthy();
  });

  it("exposes the percentage on the progressbar role + aria attrs", () => {
    render(<ProgressPill label="Restoring" done={1} total={4} />);

    // round(1/4*100) = 25
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("25");
    expect(bar.getAttribute("aria-valuemin")).toBe("0");
    expect(bar.getAttribute("aria-valuemax")).toBe("100");
    expect(bar.getAttribute("aria-label")).toBe("Restoring 25%");
  });

  it("shows 0% (and avoids divide-by-zero) when total is 0", () => {
    render(<ProgressPill label="Uploading" done={0} total={0} />);

    expect(screen.getByText(/0%/)).toBeTruthy();
    expect(screen.getByText("(0/0)")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
      "0",
    );
  });

  it("shows 100% when the batch is complete", () => {
    render(<ProgressPill label="Deleting" done={7} total={7} />);

    expect(screen.getByText(/100%/)).toBeTruthy();
    expect(screen.getByText("(7/7)")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
      "100",
    );
  });
});
