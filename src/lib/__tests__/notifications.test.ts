import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  sendToGoogleChat,
  getOrgSpaceInfo,
  notifyChannel,
  notifyWorkspaceChannel,
  mentionPerson,
  getMentionTags,
  getTeamMentionTags,
  notifyPerson,
  fetchSpaceMembers,
  syncGoogleChatIds,
  sendDmViaChatApiByPersonId,
} from "@/lib/notifications";

// google-auth-library returns null auth when env vars are unset (default in
// tests), so the Chat-API paths early-return — we cover those branches plus
// the webhook + supabase-query paths via mocked fetch / supabase.
const realFetch = global.fetch;
beforeEach(() => {
  delete process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  delete process.env.GOOGLE_PRIVATE_KEY;
});
afterEach(() => {
  global.fetch = realFetch;
  vi.restoreAllMocks();
});

// Minimal supabase stub: from(table).select().eq()/in()/is()/single()/maybeSingle()
function fakeSupabase(handlers: Record<string, unknown>) {
  return {
    from(table: string) {
      const result = handlers[table] ?? { data: null, error: null };
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "is", "update"]) {
        chain[m] = () => chain;
      }
      chain.single = () => Promise.resolve(result);
      chain.maybeSingle = () => Promise.resolve(result);
      // terminal awaitable (for queries without single)
      chain.then = (res: (v: unknown) => void) => res(result);
      return chain;
    },
  } as never;
}

describe("mentionPerson", () => {
  it("uses google chat id when present, else @name", () => {
    expect(mentionPerson("Sam", "users/1")).toBe("<users/1>");
    expect(mentionPerson("Sam", null)).toBe("@Sam");
  });
});

describe("sendToGoogleChat", () => {
  it("returns true on ok response", async () => {
    global.fetch = vi.fn(async () => ({ ok: true }) as Response);
    expect(await sendToGoogleChat("https://hook", "hi")).toBe(true);
  });
  it("returns false on non-ok", async () => {
    global.fetch = vi.fn(async () => ({ ok: false, status: 500, text: async () => "no" }) as Response);
    expect(await sendToGoogleChat("https://hook", "hi")).toBe(false);
  });
  it("returns false when fetch throws", async () => {
    global.fetch = vi.fn(async () => { throw new Error("net"); });
    expect(await sendToGoogleChat("https://hook", "hi")).toBe(false);
  });
});

describe("getOrgSpaceInfo", () => {
  it("extracts webhook + space name from settings", async () => {
    const sb = fakeSupabase({
      organizations: {
        data: { settings: { chat_channel_webhook_url: "https://chat.googleapis.com/v1/spaces/AAA/messages?x=1" } },
        error: null,
      },
    });
    const info = await getOrgSpaceInfo(sb, "org1");
    expect(info.webhookUrl).toContain("spaces/AAA");
    expect(info.spaceName).toBe("spaces/AAA");
  });
  it("returns nulls when no webhook configured", async () => {
    const sb = fakeSupabase({ organizations: { data: { settings: {} }, error: null } });
    const info = await getOrgSpaceInfo(sb, "org1");
    expect(info.webhookUrl).toBeNull();
    expect(info.spaceName).toBeNull();
  });
});

describe("notifyChannel", () => {
  it("no-op when org has no webhook", async () => {
    const sb = fakeSupabase({ organizations: { data: { settings: {} }, error: null } });
    global.fetch = vi.fn();
    await notifyChannel(sb, "org1", "msg");
    expect(global.fetch).not.toHaveBeenCalled();
  });
  it("falls back to webhook POST when Chat API unavailable", async () => {
    const sb = fakeSupabase({
      organizations: { data: { settings: { chat_channel_webhook_url: "https://hook/spaces/AAA/x" } }, error: null },
    });
    global.fetch = vi.fn(async () => ({ ok: true }) as Response);
    await notifyChannel(sb, "org1", "msg");
    expect(global.fetch).toHaveBeenCalled();
  });
});

describe("notifyWorkspaceChannel", () => {
  it("stays silent without a workspace webhook (no OKR fallback)", async () => {
    const sb = fakeSupabase({
      organizations: { data: { settings: { chat_channel_webhook_url: "https://okr/hook" } }, error: null },
    });
    global.fetch = vi.fn();
    await notifyWorkspaceChannel(sb, "org1", "msg");
    expect(global.fetch).not.toHaveBeenCalled();
  });
  it("posts to the workspace webhook when configured", async () => {
    const sb = fakeSupabase({
      organizations: { data: { settings: { workspace_channel_webhook_url: "https://ws/hook" } }, error: null },
    });
    global.fetch = vi.fn(async () => ({ ok: true }) as Response);
    await notifyWorkspaceChannel(sb, "org1", "msg");
    expect(global.fetch).toHaveBeenCalled();
  });
});

describe("getMentionTags / getTeamMentionTags", () => {
  it("returns '' for empty person list", async () => {
    const sb = fakeSupabase({});
    expect(await getMentionTags(sb, [])).toBe("");
  });
  it("joins mention tags for people", async () => {
    const sb = fakeSupabase({
      people: { data: [{ name: "Sam", google_chat_id: "users/1" }, { name: "Lee", google_chat_id: null }], error: null },
    });
    expect(await getMentionTags(sb, ["a", "b"])).toBe("<users/1> @Lee");
  });
  it("getTeamMentionTags skips inactive members", async () => {
    const sb = fakeSupabase({
      person_teams: {
        data: [
          { person: { name: "Sam", google_chat_id: null, is_active: true } },
          { person: { name: "Old", google_chat_id: null, is_active: false } },
        ],
        error: null,
      },
    });
    expect(await getTeamMentionTags(sb, "team1")).toBe("@Sam");
  });
});

describe("notifyPerson", () => {
  it("posts to the person's webhook when set", async () => {
    const sb = fakeSupabase({ people: { data: { chat_webhook_url: "https://p/hook" }, error: null } });
    global.fetch = vi.fn(async () => ({ ok: true }) as Response);
    await notifyPerson(sb, "p1", "msg");
    expect(global.fetch).toHaveBeenCalled();
  });
  it("no-op when person has no webhook", async () => {
    const sb = fakeSupabase({ people: { data: { chat_webhook_url: null }, error: null } });
    global.fetch = vi.fn();
    await notifyPerson(sb, "p1", "msg");
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("Chat-API paths early-return without service-account env", () => {
  it("fetchSpaceMembers returns [] when auth unconfigured", async () => {
    expect(await fetchSpaceMembers("spaces/AAA")).toEqual([]);
  });
  it("syncGoogleChatIds returns zero when no space configured", async () => {
    const sb = fakeSupabase({ organizations: { data: { settings: {} }, error: null } });
    expect(await syncGoogleChatIds(sb, "org1")).toEqual({ updated: 0, matched: [], unmatched: [] });
  });
  it("sendDmViaChatApiByPersonId no-ops when person not synced", async () => {
    const sb = fakeSupabase({ people: { data: { google_chat_id: null }, error: null } });
    await expect(sendDmViaChatApiByPersonId(sb, "p1", "hi")).resolves.toBeUndefined();
  });
});
