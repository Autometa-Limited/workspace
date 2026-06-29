// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

// The 403 "you can't open this" card. Its verdict sits UNDER a scratch-off foil
// (a ScratchCard canvas) inside a stitched DashedCard, with a charcoal
// AccessDeniedStamp as the hero. jsdom has no real canvas (getContext → null),
// so the foil paint is a no-op here; we assert the revealed content + the
// component tree render without crashing.

import { PageAccessDenied } from "../page-access-denied";

describe("PageAccessDenied (403 scratch card)", () => {
  it("renders the orphan/stray copy under the foil", () => {
    render(<PageAccessDenied orphan />);
    expect(screen.getByText("Visible to its owner only")).toBeTruthy();
    expect(screen.getByText("Back to workspace")).toBeTruthy();
  });

  it("renders the generic restricted copy when not an orphan", () => {
    render(<PageAccessDenied />);
    expect(
      screen.getByText("You don’t have access to this page"),
    ).toBeTruthy();
  });

  it("draws the ACCESS DENIED stamp + a scratch foil canvas", () => {
    const { container } = render(<PageAccessDenied orphan />);
    // charcoal stamp svg renders its 403 code…
    expect(screen.getByText("403")).toBeTruthy();
    // …and the scratch foil overlays a <canvas>.
    expect(container.querySelector("canvas")).toBeTruthy();
  });
});
