import { describe, it, expect, vi, beforeEach } from "vitest";

// getNotifications resolves the viewer via getCurrentUser (from data/common) and
// queries `notifications` through the admin client. Mock both; record the .eq()
// filters so we can assert the read-status filtering the Inbox tabs rely on.
const h = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  eqCalls: [] as [string, unknown][],
  resp: { data: [{ id: "n1" }] as unknown[], count: 7, error: null as unknown },
}));

vi.mock("@/lib/data/common", () => ({ getCurrentUser: h.getCurrentUser }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(async () => ({
    from: () => {
      // Chainable query builder; awaiting it resolves the recorded response.
      const qb: Record<string, unknown> = {};
      for (const m of ["select", "order", "range"]) qb[m] = () => qb;
      qb.eq = (col: string, val: unknown) => {
        h.eqCalls.push([col, val]);
        return qb;
      };
      (qb as { then: unknown }).then = (resolve: (v: unknown) => unknown) =>
        resolve(h.resp);
      return qb;
    },
  })),
}));

import { getNotifications } from "@/lib/actions/notifications";

beforeEach(() => {
  h.eqCalls.length = 0;
  h.resp.data = [{ id: "n1" }];
  h.resp.count = 7;
  h.resp.error = null;
  h.getCurrentUser.mockResolvedValue({ id: "p1", org_id: "o1" });
});

const isReadCalls = () => h.eqCalls.filter(([c]) => c === "is_read");

describe("getNotifications — read filter + pagination", () => {
  it("returns the rows and the exact total (for Load-more)", async () => {
    const out = await getNotifications({ limit: 20, offset: 0 });
    expect(out.notifications).toHaveLength(1);
    expect(out.total).toBe(7);
  });

  it("scopes to the current person + org", async () => {
    await getNotifications({});
    expect(h.eqCalls).toContainEqual(["person_id", "p1"]);
    expect(h.eqCalls).toContainEqual(["org_id", "o1"]);
  });

  it("isRead:true filters is_read = true (Read tab)", async () => {
    await getNotifications({ isRead: true });
    expect(isReadCalls()).toEqual([["is_read", true]]);
  });

  it("isRead:false filters is_read = false (Unread tab)", async () => {
    await getNotifications({ isRead: false });
    expect(isReadCalls()).toEqual([["is_read", false]]);
  });

  it("isRead takes precedence over unreadOnly", async () => {
    await getNotifications({ isRead: true, unreadOnly: true });
    expect(isReadCalls()).toEqual([["is_read", true]]);
  });

  it("unreadOnly (without isRead) still filters is_read = false", async () => {
    await getNotifications({ unreadOnly: true });
    expect(isReadCalls()).toEqual([["is_read", false]]);
  });

  it("no read filter when neither isRead nor unreadOnly is set", async () => {
    await getNotifications({});
    expect(isReadCalls()).toEqual([]);
  });

  it("returns empty when there's no signed-in user", async () => {
    h.getCurrentUser.mockResolvedValue(null);
    const out = await getNotifications({});
    expect(out).toEqual({ notifications: [], total: 0 });
  });
});
