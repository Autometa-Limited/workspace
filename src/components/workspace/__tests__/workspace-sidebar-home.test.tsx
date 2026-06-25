// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

// Regression: the sidebar "Home" tab (the house in the dashed pill) only
// switched the sidebar panel to the pages tree — it did NOT navigate the main
// view back to /workspace. From a sub-page it read as "Home isn't clickable".
// It must now also router.push("/workspace").

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/workspace/some-sub-page",
}));

vi.mock("@/lib/workspace/notify", () => ({
  getUnreadCount: vi.fn().mockResolvedValue(0),
}));
vi.mock("@/contexts/user-context", () => ({
  useUserSafe: () => ({ user: { id: "u1", name: "Tester" } }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
    removeChannel: vi.fn(),
  }),
}));
vi.mock("@/lib/actions/workspace", () => ({
  createTeamspace: vi.fn(),
  createPage: vi.fn(),
  createDatabase: vi.fn(),
  archivePage: vi.fn(),
  restorePage: vi.fn(),
  updatePageTitle: vi.fn(),
  getWorkspaceChildren: vi.fn().mockResolvedValue([]),
  reorderWorkspacePages: vi.fn(),
}));
vi.mock("../use-room-prefetch", () => ({ useRoomPrefetch: () => {} }));
// The sidebar now calls useConfirm() (delete confirmation) at render — without
// a ConfirmProvider it would throw, so stub it to a no-op approve.
vi.mock("../confirm-dialog", () => ({ useConfirm: () => async () => true }));
// Stub the heavy child surfaces — we only care about the header's Home tab.
vi.mock("../workspace-inbox", () => ({ WorkspaceInboxPanel: () => null }));
vi.mock("../workspace-search-panel", () => ({ WorkspaceSearchPanel: () => null }));
vi.mock("../import-markdown-dialog", () => ({ ImportMarkdownDialog: () => null }));
vi.mock("../create-teamspace-dialog", () => ({ CreateTeamspaceDialog: () => null }));
vi.mock("../workspace-search-dialog", () => ({ WorkspaceSearchDialog: () => null }));
vi.mock("../workspace-switcher", () => ({ WorkspaceSwitcher: () => null }));
vi.mock("../workspace-account", () => ({ WorkspaceAccount: () => null }));
vi.mock("../render-stored-icon", () => ({ RenderStoredIcon: () => null }));
vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    ...rest
  }: {
    children: React.ReactNode;
    href: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { WorkspaceSidebar } from "../workspace-sidebar";

function renderSidebar() {
  return render(
    <WorkspaceSidebar
      pages={[]}
      teamspaces={[]}
      favorites={[]}
      orgId="org-1"
      orgSlug="acme"
    />,
  );
}

describe("WorkspaceSidebar — Home tab", () => {
  beforeEach(() => vi.clearAllMocks());

  it("navigates to /workspace when the Home tab is clicked", () => {
    renderSidebar();

    // The Home tab carries title="Home" (distinct from the grid link's
    // title="Workspace home").
    const home = document.querySelector<HTMLButtonElement>(
      'button[title="Home"]',
    );
    expect(home).toBeTruthy();

    fireEvent.click(home!);

    expect(push).toHaveBeenCalledWith("/workspace");
  });

  it("keeps the top grid link pointing at /workspace too", () => {
    renderSidebar();
    const grid = document.querySelector<HTMLAnchorElement>(
      'a[title="Workspace home"]',
    );
    expect(grid).toBeTruthy();
    expect(grid!.getAttribute("href")).toBe("/workspace");
  });
});
