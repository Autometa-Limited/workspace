// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";

// The charcoal/pencil background field extracted from the login page. Pure,
// deterministic SVG (no window, no canvas) — assert it renders the sketch
// filter + a non-trivial scatter of doodle/​signal svgs.

import { SketchDoodles, SketchFilter } from "../sketch-doodles";

describe("SketchDoodles", () => {
  it("renders the sketch filter and a scatter of doodles", () => {
    const { container } = render(<SketchDoodles />);
    // the reusable charcoal filter
    expect(container.querySelector("filter#sketch")).toBeTruthy();
    // a busy field of svgs (icons + signal connectors)
    expect(container.querySelectorAll("svg").length).toBeGreaterThan(50);
  });

  it("SketchFilter accepts a custom id", () => {
    const { container } = render(<SketchFilter id="sketch-stamp" />);
    expect(container.querySelector("filter#sketch-stamp")).toBeTruthy();
  });
});
