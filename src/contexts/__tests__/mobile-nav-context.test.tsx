// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import {
  MobileNavProvider,
  useMobileNav,
} from "@/contexts/mobile-nav-context";
import type { MobileNavContextType } from "@/contexts/mobile-nav-context";

// The provider used to spread `value={props}`, minting a new object every
// render and re-rendering every consumer. It now memoises the value, so the
// same prop references yield a referentially-stable context value.

function Capture({ onValue }: { onValue: (v: unknown) => void }) {
  onValue(useMobileNav());
  return null;
}

describe("MobileNavProvider", () => {
  it("keeps the context value referentially stable across re-renders with the same props", () => {
    const captured: unknown[] = [];
    const props: MobileNavContextType = {
      orgSlug: "acme",
      hasWorkspace: true,
      teams: [],
    };

    const { rerender } = render(
      <MobileNavProvider {...props}>
        <Capture onValue={(v) => captured.push(v)} />
      </MobileNavProvider>,
    );

    // Re-render with the SAME prop references.
    rerender(
      <MobileNavProvider {...props}>
        <Capture onValue={(v) => captured.push(v)} />
      </MobileNavProvider>,
    );

    expect(captured.length).toBeGreaterThanOrEqual(2);
    expect(captured[0]).toBe(captured[captured.length - 1]);
  });

  it("produces a new value when a prop actually changes", () => {
    const captured: unknown[] = [];

    const { rerender } = render(
      <MobileNavProvider orgSlug="acme" hasWorkspace={true}>
        <Capture onValue={(v) => captured.push(v)} />
      </MobileNavProvider>,
    );

    rerender(
      <MobileNavProvider orgSlug="globex" hasWorkspace={true}>
        <Capture onValue={(v) => captured.push(v)} />
      </MobileNavProvider>,
    );

    expect(captured[0]).not.toBe(captured[captured.length - 1]);
    expect((captured[captured.length - 1] as MobileNavContextType).orgSlug).toBe(
      "globex",
    );
  });

  it("exposes the provided values through useMobileNav", () => {
    let seen: MobileNavContextType | null = null;
    render(
      <MobileNavProvider orgSlug="acme" hasWorkspace={false}>
        <Capture onValue={(v) => (seen = v as MobileNavContextType)} />
      </MobileNavProvider>,
    );
    expect(seen!).not.toBeNull();
    expect(seen!.orgSlug).toBe("acme");
    expect(seen!.hasWorkspace).toBe(false);
  });
});
