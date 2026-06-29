// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// EmptyPageActions is the "Get started with" bar on an empty page. Two changes
// pinned here:
//   1. The "Ask AI" and "Form" pills were removed (Ask AI's dialog unmounted
//      mid-request when the page stopped being empty; Form was disabled).
//   2. It now takes a `visible` prop: the component stays MOUNTED regardless
//      (so an open "Generate template with AI" dialog isn't torn down when the
//      page turns non-empty), and only the bar hides when visible=false.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
// CreateTemplateDialog is loaded via next/dynamic (ssr:false) and pulls in
// BlockNote; stub dynamic so it never imports under test.
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/lib/actions/workspace", () => ({
  createDatabase: vi.fn(),
  getAllOrgTemplates: vi.fn().mockResolvedValue([]),
  applyTemplateToPage: vi.fn(),
}));
vi.mock("@/lib/workspace/tree-broadcast", () => ({
  broadcastWorkspaceTreeChanged: vi.fn(),
}));
vi.mock("@/lib/utils/page-slug", () => ({
  workspacePageHref: () => "/workspace/x",
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { EmptyPageActions } from "../empty-page-actions";

describe("EmptyPageActions", () => {
  it("shows the working pills and NOT the removed Ask AI / Form pills", () => {
    render(<EmptyPageActions pageId="p1" orgSlug="org" visible />);

    expect(screen.getByText("Get started with")).toBeTruthy();
    expect(screen.getByText("Database")).toBeTruthy();
    expect(screen.getByText("Templates")).toBeTruthy();

    expect(screen.queryByText("Ask AI")).toBeNull();
    expect(screen.queryByText("Form")).toBeNull();
  });

  it("hides the quick-action bar when visible=false (component still mounts)", () => {
    const { container } = render(
      <EmptyPageActions pageId="p1" orgSlug="org" visible={false} />,
    );

    expect(screen.queryByText("Get started with")).toBeNull();
    expect(screen.queryByText("Database")).toBeNull();
    expect(screen.queryByText("Templates")).toBeNull();
    // It rendered (no crash) — just with the bar gated off.
    expect(container).toBeTruthy();
  });

  it("defaults visible to true", () => {
    render(<EmptyPageActions pageId="p1" orgSlug="org" />);
    expect(screen.getByText("Get started with")).toBeTruthy();
  });
});
