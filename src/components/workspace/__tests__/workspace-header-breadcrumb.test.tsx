// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// Breadcrumb coverage for WorkspaceHeader.
//
// We exercise the three breadcrumb pieces that have observable, accessible
// output:
//   1. the leading "Workspace home" link (always present),
//   2. the scope-root popover trigger label (Private vs a teamspace name),
//   3. the last breadcrumb crumb's title.
//
// WorkspaceHeader pulls in several heavy client components (ShareDialog,
// CustomizePageDialog, NotificationBell, AvatarStack, MoveToTeamspaceDialog)
// plus server actions and next/navigation. None of those are relevant to the
// breadcrumb, so we stub them down to trivial render-nothing components and
// vi.fn() actions to keep the render clean in jsdom.

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));

// Heavy child components → trivial stubs.
vi.mock("../share-dialog", () => ({
  ShareDialog: () => null,
}));
vi.mock("../customize-page-dialog", () => ({
  CustomizePageDialog: () => null,
}));
vi.mock("../move-to-teamspace-dialog", () => ({
  MoveToTeamspaceDialog: () => null,
}));
vi.mock("../avatar-stack", () => ({
  AvatarStack: () => null,
}));
vi.mock("@/components/layout/notification-bell", () => ({
  NotificationBell: () => null,
}));
// RenderStoredIcon renders icon glyphs; we never assert on its output, so
// a trivial stub keeps the DOM small and avoids icon-registry work.
vi.mock("../render-stored-icon", () => ({
  RenderStoredIcon: () => null,
}));

// Server actions imported by the component — never invoked in these tests,
// but the module must resolve. Stub each to a no-op.
vi.mock("@/lib/actions/workspace", () => ({
  archivePage: vi.fn(),
  updatePageIcon: vi.fn(),
  toggleFavoritePage: vi.fn(),
  createTemplateFromRow: vi.fn(),
  duplicatePage: vi.fn(),
  setPageLock: vi.fn(),
}));
vi.mock("@/lib/actions/workspace-export", () => ({
  exportPageAsMarkdown: vi.fn(),
  exportDatabaseAsCsv: vi.fn(),
}));

import { WorkspaceHeader } from "../workspace-header";

describe("WorkspaceHeader — breadcrumb", () => {
  it("always renders the leading 'Workspace home' link (Private page)", () => {
    render(
      <WorkspaceHeader
        orgSlug="acme"
        breadcrumbs={[{ id: "p1", title: "My Private Note" }]}
        currentTeamspaceId={null}
        currentTeamspaceName="Private"
      />,
    );

    const home = screen.getByLabelText("Workspace home");
    expect(home).toBeTruthy();
    expect(home.getAttribute("href")).toBe("/workspace");
  });

  it("always renders the leading 'Workspace home' link (teamspace page)", () => {
    render(
      <WorkspaceHeader
        orgSlug="acme"
        breadcrumbs={[{ id: "p2", title: "Eng Doc" }]}
        currentTeamspaceId="ts-1"
        currentTeamspaceName="Engineering"
      />,
    );

    const home = screen.getByLabelText("Workspace home");
    expect(home).toBeTruthy();
    expect(home.getAttribute("href")).toBe("/workspace");
  });

  it("shows the 'Private' scope label when currentTeamspaceId is null", () => {
    render(
      <WorkspaceHeader
        orgSlug="acme"
        breadcrumbs={[{ id: "p1", title: "My Private Note" }]}
        currentTeamspaceId={null}
        currentTeamspaceName="Private"
      />,
    );

    expect(screen.getByText("Private")).toBeTruthy();
  });

  it("shows the teamspace name as the scope label when currentTeamspaceId is a string", () => {
    render(
      <WorkspaceHeader
        orgSlug="acme"
        breadcrumbs={[{ id: "p2", title: "Eng Doc" }]}
        currentTeamspaceId="ts-1"
        currentTeamspaceName="Engineering"
      />,
    );

    expect(screen.getByText("Engineering")).toBeTruthy();
  });

  it("renders the last breadcrumb crumb's title", () => {
    render(
      <WorkspaceHeader
        orgSlug="acme"
        breadcrumbs={[
          { id: "parent", title: "Parent Page" },
          { id: "leaf", title: "Leaf Page Title" },
        ]}
        currentTeamspaceId="ts-1"
        currentTeamspaceName="Engineering"
      />,
    );

    expect(screen.getByText("Leaf Page Title")).toBeTruthy();
  });
});
