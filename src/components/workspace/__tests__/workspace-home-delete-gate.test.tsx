// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

// The owner-level "Delete all" sweep on the workspace home must only show for
// the org_owner. A non-owner member sees individual pages (and can delete the
// ones they created) but never the bulk "Delete all" affordance.

const roleRef = { current: "member" as string };
vi.mock("@/contexts/user-context", () => ({
  useUserSafe: () => ({ user: { id: "u1", role: roleRef.current } }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("../confirm-dialog", () => ({ useConfirm: () => async () => true }));
vi.mock("../workspace-theme-picker", () => ({ WorkspaceThemePicker: () => null }));
vi.mock("../render-stored-icon", () => ({ RenderStoredIcon: () => null }));
vi.mock("../workspace-illustration", () => ({ WorkspaceIllustration: () => null }));
vi.mock("../use-room-prefetch", () => ({
  useRoomPrefetch: () => ({ onMouseEnter: vi.fn(), onMouseLeave: vi.fn() }),
}));
vi.mock("@/lib/actions/workspace", () => ({
  createPage: vi.fn(),
  createDatabase: vi.fn(),
  archivePage: vi.fn(),
  deleteTeamspace: vi.fn(),
}));
vi.mock("@/lib/workspace/tree-broadcast", () => ({
  broadcastWorkspaceTreeChanged: vi.fn(),
}));
vi.mock("next/link", () => ({
  default: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));

import { WorkspaceHome } from "../workspace-home";

const PAGE = {
  id: "p1",
  title: "Owner Doc",
  icon: null,
  page_type: "page",
  parent_id: null,
  teamspace_id: null,
  updated_at: "2026-06-01T00:00:00Z",
};

function renderHome() {
  return render(
    <WorkspaceHome
      pages={[PAGE as never]}
      teamspaces={[]}
      favorites={[]}
      initialThemeId="default"
      initialHomeIllustration={null as never}
    />,
  );
}

describe("WorkspaceHome — Delete all gating", () => {
  beforeEach(() => vi.clearAllMocks());

  it("hides 'Delete all' for a non-owner member", () => {
    roleRef.current = "member";
    renderHome();
    expect(screen.queryByText(/delete all/i)).toBeNull();
  });

  it("shows 'Delete all' for the org_owner", () => {
    roleRef.current = "org_owner";
    renderHome();
    expect(screen.getByText(/delete all/i)).toBeTruthy();
  });
});
