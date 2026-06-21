import { describe, it, expect, vi, beforeEach } from "vitest";

// The workspace notify boundary just delegates to the OKR notifications action
// (so the box stays extractable — boundary.test.ts enforces the indirection).
// Assert each wrapper forwards args + return value to its impl.
const impl = vi.hoisted(() => ({
  createNotification: vi.fn(async () => undefined),
  sendWorkspaceAlert: vi.fn(async () => ({ ok: true })),
  getNotifications: vi.fn(async () => [{ id: "n1" }]),
  getUnreadCount: vi.fn(async () => 3),
  markAsRead: vi.fn(async () => ({ ok: true })),
  markAllAsRead: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/actions/notifications", () => impl);

import {
  createNotification,
  sendWorkspaceAlert,
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
} from "@/lib/workspace/notify";

beforeEach(() => Object.values(impl).forEach((f) => f.mockClear()));

describe("workspace notify boundary", () => {
  it("createNotification forwards args", async () => {
    await createNotification("p1" as never, "o1" as never, "workspace_invite" as never, "T" as never);
    expect(impl.createNotification).toHaveBeenCalledWith("p1", "o1", "workspace_invite", "T");
  });
  it("getNotifications returns the impl result", async () => {
    expect(await getNotifications()).toEqual([{ id: "n1" }]);
    expect(impl.getNotifications).toHaveBeenCalledOnce();
  });
  it("getUnreadCount returns the impl count", async () => {
    expect(await getUnreadCount()).toBe(3);
  });
  it("sendWorkspaceAlert / markAsRead / markAllAsRead delegate", async () => {
    await sendWorkspaceAlert("x" as never);
    await markAsRead("n1" as never);
    await markAllAsRead();
    expect(impl.sendWorkspaceAlert).toHaveBeenCalledWith("x");
    expect(impl.markAsRead).toHaveBeenCalledWith("n1");
    expect(impl.markAllAsRead).toHaveBeenCalledOnce();
  });
});
