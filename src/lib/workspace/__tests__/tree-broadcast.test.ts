// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import {
  WORKSPACE_TREE_CHANGED_EVENT,
  broadcastWorkspaceTreeChanged,
} from "@/lib/workspace/tree-broadcast";

// The home grid and the sidebar are separate components; they stay in sync via
// this window event. Home dispatches it after a delete; the sidebar listens and
// refreshes. This guards the contract both sides depend on.

describe("broadcastWorkspaceTreeChanged", () => {
  afterEach(() => vi.restoreAllMocks());

  it("dispatches the tree-changed event a listener receives", () => {
    const listener = vi.fn();
    window.addEventListener(WORKSPACE_TREE_CHANGED_EVENT, listener);

    broadcastWorkspaceTreeChanged();

    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(WORKSPACE_TREE_CHANGED_EVENT, listener);
  });

  it("uses the shared event name (no drift between dispatcher and listener)", () => {
    expect(WORKSPACE_TREE_CHANGED_EVENT).toBe("workspace-tree-changed");
  });

  it("a removed listener no longer fires", () => {
    const listener = vi.fn();
    window.addEventListener(WORKSPACE_TREE_CHANGED_EVENT, listener);
    window.removeEventListener(WORKSPACE_TREE_CHANGED_EVENT, listener);

    broadcastWorkspaceTreeChanged();

    expect(listener).not.toHaveBeenCalled();
  });
});
