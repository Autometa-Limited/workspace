// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ChartTooltip } from "../chart-blocks-inner";

// The default Recharts tooltip shows a bare value ("71"), which is meaningless
// on its own. ChartTooltip adds the category name, the value, and — for
// pie/donut — its share of the total. These assert that formatting; the wiring
// into each chart is trivial (Tooltip content={<ChartTooltip/>}).
// (No jest-dom in this project, so assertions use truthiness/null.)

describe("ChartTooltip", () => {
  it("renders nothing when inactive or empty", () => {
    const { container: a } = render(<ChartTooltip active={false} />);
    expect(a.firstChild).toBeNull();
    const { container: b } = render(<ChartTooltip active payload={[]} />);
    expect(b.firstChild).toBeNull();
  });

  it("prefers the data point's label over the series key", () => {
    // Cartesian charts pass name="value" (the series key) — the category must
    // still win so a bar reads "Q1", not "value".
    render(
      <ChartTooltip
        active
        label="Q1"
        payload={[{ name: "value", value: 45, payload: { label: "Q1" } }]}
      />,
    );
    expect(screen.getByText("Q1")).toBeTruthy();
    expect(screen.queryByText("value")).toBeNull();
  });

  it("shows the percentage share when a total is supplied (donut)", () => {
    render(
      <ChartTooltip
        active
        total={236}
        payload={[{ name: "Q1", value: 45, payload: { label: "Q1" } }]}
      />,
    );
    // 45 / 236 = 19.1%
    expect(screen.getByText(/19\.1%/)).toBeTruthy();
    expect(screen.getByText(/45/)).toBeTruthy();
  });

  it("omits the percentage when no total (bar/line)", () => {
    render(
      <ChartTooltip
        active
        label="Q1"
        payload={[{ name: "value", value: 45, payload: { label: "Q1" } }]}
      />,
    );
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it("formats large values with thousands separators", () => {
    render(
      <ChartTooltip
        active
        payload={[{ name: "Big", value: 1234567, payload: { label: "Big" } }]}
      />,
    );
    expect(screen.getByText(/1,234,567/)).toBeTruthy();
  });
});
