import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const getAccessTokenMock = vi.fn();
const getClientMock = vi.fn(async () => ({
  getAccessToken: getAccessTokenMock,
}));
const GoogleAuthMock = vi.fn(() => ({ getClient: getClientMock }));

vi.mock("google-auth-library", () => ({
  GoogleAuth: GoogleAuthMock,
}));

async function importFresh() {
  vi.resetModules();
  return import("../notifications");
}

function makeSupabase(handlers: {
  organizations?: () => unknown;
  people?: () => unknown;
  person_teams?: () => unknown;
  peopleUpdate?: () => unknown;
}) {
  return {
    from: vi.fn((table: string) => {
      if (table === "organizations" && handlers.organizations) {
        return handlers.organizations();
      }
      if (table === "people") {
        const peopleHandler = handlers.people;
        const updateHandler = handlers.peopleUpdate;
        return {
          select: vi.fn(() => peopleHandler!()),
          update: vi.fn(() => ({
            eq: vi.fn(async () =>
              updateHandler ? updateHandler() : { error: null },
            ),
          })),
        };
      }
      if (table === "person_teams" && handlers.person_teams) {
        return handlers.person_teams();
      }
      throw new Error(`unexpected table: ${table}`);
    }),
  } as never;
}

describe("lib/notifications", () => {
  beforeEach(() => {
    GoogleAuthMock.mockClear();
    getClientMock.mockClear();
    getAccessTokenMock.mockReset();
    getAccessTokenMock.mockResolvedValue({ token: "tok-123" });

    delete process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
    delete process.env.GOOGLE_PRIVATE_KEY;

    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});

    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("mentionPerson", () => {
    it("returns Google Chat user tag when google_chat_id is provided", async () => {
      const { mentionPerson } = await importFresh();
      expect(mentionPerson("Adil", "users/12345")).toBe("<users/12345>");
    });

    it("falls back to @name when google_chat_id is null", async () => {
      const { mentionPerson } = await importFresh();
      expect(mentionPerson("Adil", null)).toBe("@Adil");
    });
  });

  describe("sendToGoogleChat", () => {
    it("returns true on a 200 response", async () => {
      vi.mocked(fetch).mockResolvedValue({ ok: true } as Response);
      const { sendToGoogleChat } = await importFresh();

      const ok = await sendToGoogleChat("https://chat/url", "hello");

      expect(ok).toBe(true);
      expect(fetch).toHaveBeenCalledWith(
        "https://chat/url",
        expect.objectContaining({ method: "POST" }),
      );
    });

    it("returns false when the webhook responds non-2xx", async () => {
      vi.mocked(fetch).mockResolvedValue({
        ok: false,
        status: 503,
        text: async () => "down",
      } as Response);

      const { sendToGoogleChat } = await importFresh();
      const ok = await sendToGoogleChat("url", "msg");

      expect(ok).toBe(false);
    });

    it("returns false when fetch throws", async () => {
      vi.mocked(fetch).mockRejectedValue(new Error("network"));
      const { sendToGoogleChat } = await importFresh();

      const ok = await sendToGoogleChat("url", "msg");

      expect(ok).toBe(false);
    });
  });

  describe("getOrgSpaceInfo", () => {
    it("extracts space name from a chat webhook URL", async () => {
      const supabase = makeSupabase({
        organizations: () => ({
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(async () => ({
                data: {
                  settings: {
                    chat_channel_webhook_url:
                      "https://chat.googleapis.com/v1/spaces/AAQALe8LxuE/messages?key=x",
                  },
                },
              })),
            })),
          })),
        }),
      });

      const { getOrgSpaceInfo } = await importFresh();
      const info = await getOrgSpaceInfo(supabase, "org-1");

      expect(info.spaceName).toBe("spaces/AAQALe8LxuE");
      expect(info.webhookUrl).toContain("AAQALe8LxuE");
    });

    it("returns null for both fields when no webhook is set", async () => {
      const supabase = makeSupabase({
        organizations: () => ({
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(async () => ({ data: { settings: null } })),
            })),
          })),
        }),
      });

      const { getOrgSpaceInfo } = await importFresh();
      const info = await getOrgSpaceInfo(supabase, "org-1");

      expect(info.webhookUrl).toBeNull();
      expect(info.spaceName).toBeNull();
    });

    it("returns null spaceName when webhook URL has no /spaces/ segment", async () => {
      const supabase = makeSupabase({
        organizations: () => ({
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(async () => ({
                data: {
                  settings: {
                    chat_channel_webhook_url: "https://other.example/post",
                  },
                },
              })),
            })),
          })),
        }),
      });

      const { getOrgSpaceInfo } = await importFresh();
      const info = await getOrgSpaceInfo(supabase, "org-1");

      expect(info.spaceName).toBeNull();
    });
  });

  describe("notifyChannel", () => {
    function supabaseWithWebhook(webhookUrl: string | null) {
      return makeSupabase({
        organizations: () => ({
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(async () => ({
                data: {
                  settings: webhookUrl
                    ? { chat_channel_webhook_url: webhookUrl }
                    : null,
                },
              })),
            })),
          })),
        }),
      });
    }

    it("does nothing when no webhook is configured", async () => {
      const { notifyChannel } = await importFresh();
      await notifyChannel(supabaseWithWebhook(null), "org-1", "hi");
      expect(fetch).not.toHaveBeenCalled();
    });

    it("uses Chat API when service account is configured", async () => {
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "svc@x";
      process.env.GOOGLE_PRIVATE_KEY = "key\\nline2";
      vi.mocked(fetch).mockResolvedValue({ ok: true } as Response);

      const { notifyChannel } = await importFresh();
      await notifyChannel(
        supabaseWithWebhook(
          "https://chat.googleapis.com/v1/spaces/AAA/messages?key=x",
        ),
        "org-1",
        "hello",
      );

      expect(fetch).toHaveBeenCalledTimes(1);
      const url = vi.mocked(fetch).mock.calls[0]![0] as string;
      expect(url).toContain("spaces/AAA/messages");
      expect(GoogleAuthMock).toHaveBeenCalled();
    });

    it("falls back to webhook POST when Chat API fails", async () => {
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "svc@x";
      process.env.GOOGLE_PRIVATE_KEY = "key";
      vi.mocked(fetch)
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          text: async () => "x",
        } as Response)
        .mockResolvedValueOnce({ ok: true } as Response);

      const { notifyChannel } = await importFresh();
      await notifyChannel(
        supabaseWithWebhook(
          "https://chat.googleapis.com/v1/spaces/AAA/messages",
        ),
        "org-1",
        "hello",
      );

      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("falls back to webhook when no Google service account is configured", async () => {
      vi.mocked(fetch).mockResolvedValue({ ok: true } as Response);

      const { notifyChannel } = await importFresh();
      await notifyChannel(
        supabaseWithWebhook(
          "https://chat.googleapis.com/v1/spaces/BBB/messages",
        ),
        "org-1",
        "hello",
      );

      expect(fetch).toHaveBeenCalledTimes(1);
      expect(GoogleAuthMock).not.toHaveBeenCalled();
    });
  });

  describe("notifyWorkspaceChannel", () => {
    function supabase(
      settings: Record<string, unknown> | null,
      error: unknown = null,
    ) {
      return makeSupabase({
        organizations: () => ({
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(async () => ({
                data: settings ? { settings } : null,
                error,
              })),
            })),
          })),
        }),
      });
    }

    it("returns silently on org-load error", async () => {
      const { notifyWorkspaceChannel } = await importFresh();
      await notifyWorkspaceChannel(
        supabase(null, { message: "boom" }),
        "org-1",
        "hi",
      );
      expect(fetch).not.toHaveBeenCalled();
    });

    it("prefers workspace_channel_webhook_url over chat_channel_webhook_url", async () => {
      vi.mocked(fetch).mockResolvedValue({ ok: true } as Response);
      const { notifyWorkspaceChannel } = await importFresh();

      await notifyWorkspaceChannel(
        supabase({
          workspace_channel_webhook_url:
            "https://chat.googleapis.com/v1/spaces/WS/messages",
          chat_channel_webhook_url:
            "https://chat.googleapis.com/v1/spaces/MAIN/messages",
        }),
        "org-1",
        "hi",
      );

      const url = vi.mocked(fetch).mock.calls[0]![0] as string;
      expect(url).toContain("spaces/WS");
    });

    it("returns silently when no webhook is configured", async () => {
      const { notifyWorkspaceChannel } = await importFresh();
      await notifyWorkspaceChannel(supabase({}), "org-1", "hi");
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe("getMentionTags / getTeamMentionTags", () => {
    it("getMentionTags returns empty string for empty input", async () => {
      const { getMentionTags } = await importFresh();
      expect(await getMentionTags({} as never, [])).toBe("");
    });

    it("getMentionTags joins mention tags with a space", async () => {
      const supabase = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            in: vi.fn(() => ({
              eq: vi.fn(async () => ({
                data: [
                  { name: "Adil", google_chat_id: "users/1" },
                  { name: "Maryam", google_chat_id: null },
                ],
              })),
            })),
          })),
        })),
      };

      const { getMentionTags } = await importFresh();
      const tags = await getMentionTags(supabase as never, ["p1", "p2"]);

      expect(tags).toBe("<users/1> @Maryam");
    });

    it("getMentionTags returns empty string when no people are found", async () => {
      const supabase = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            in: vi.fn(() => ({ eq: vi.fn(async () => ({ data: [] })) })),
          })),
        })),
      };
      const { getMentionTags } = await importFresh();
      expect(await getMentionTags(supabase as never, ["p1"])).toBe("");
    });

    it("getTeamMentionTags filters out inactive members", async () => {
      const supabase = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              is: vi.fn(async () => ({
                data: [
                  {
                    person: {
                      name: "A",
                      google_chat_id: "users/1",
                      is_active: true,
                    },
                  },
                  {
                    person: {
                      name: "B",
                      google_chat_id: null,
                      is_active: false,
                    },
                  },
                  {
                    person: {
                      name: "C",
                      google_chat_id: null,
                      is_active: true,
                    },
                  },
                ],
              })),
            })),
          })),
        })),
      };

      const { getTeamMentionTags } = await importFresh();
      const tags = await getTeamMentionTags(supabase as never, "team-1");

      expect(tags).toBe("<users/1> @C");
    });

    it("getTeamMentionTags returns empty string for an empty team", async () => {
      const supabase = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            eq: vi.fn(() => ({ is: vi.fn(async () => ({ data: [] })) })),
          })),
        })),
      };
      const { getTeamMentionTags } = await importFresh();
      expect(await getTeamMentionTags(supabase as never, "team-1")).toBe("");
    });
  });

  describe("fetchSpaceMembers", () => {
    it("returns empty array when no service account is configured", async () => {
      const { fetchSpaceMembers } = await importFresh();
      expect(await fetchSpaceMembers("spaces/X")).toEqual([]);
    });

    it("paginates through all pages and filters HUMAN members", async () => {
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "svc@x";
      process.env.GOOGLE_PRIVATE_KEY = "key";

      vi.mocked(fetch)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            memberships: [
              {
                member: {
                  type: "HUMAN",
                  name: "users/1",
                  displayName: "Adil",
                  email: "A@X",
                },
              },
              {
                member: { type: "BOT", name: "users/bot", displayName: "Bot" },
              },
            ],
            nextPageToken: "p2",
          }),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            memberships: [
              {
                member: {
                  type: "HUMAN",
                  name: "users/2",
                  displayName: "Maryam",
                  email: "",
                },
              },
            ],
          }),
        } as Response);

      const { fetchSpaceMembers } = await importFresh();
      const members = await fetchSpaceMembers("spaces/X");

      expect(members).toEqual([
        { displayName: "Adil", email: "a@x", userId: "users/1" },
        { displayName: "Maryam", email: "", userId: "users/2" },
      ]);
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("breaks the pagination loop on a non-OK response", async () => {
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "svc@x";
      process.env.GOOGLE_PRIVATE_KEY = "key";

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: async () => "x",
      } as Response);

      const { fetchSpaceMembers } = await importFresh();
      const members = await fetchSpaceMembers("spaces/X");
      expect(members).toEqual([]);
    });

    it("returns empty array when access token is missing", async () => {
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "svc@x";
      process.env.GOOGLE_PRIVATE_KEY = "key";
      getAccessTokenMock.mockResolvedValueOnce({ token: undefined });

      const { fetchSpaceMembers } = await importFresh();
      const members = await fetchSpaceMembers("spaces/X");
      expect(members).toEqual([]);
    });

    it("returns empty array when getClient throws", async () => {
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "svc@x";
      process.env.GOOGLE_PRIVATE_KEY = "key";
      getClientMock.mockRejectedValueOnce(new Error("bad"));

      const { fetchSpaceMembers } = await importFresh();
      expect(await fetchSpaceMembers("spaces/X")).toEqual([]);
    });
  });

  describe("syncGoogleChatIds", () => {
    function buildSupabase(opts: {
      webhookUrl: string | null;
      people: { id: string; name: string; email: string | null }[];
    }) {
      const updateCalls: { id: string; userId: string }[] = [];
      const supabase = {
        from: vi.fn((table: string) => {
          if (table === "organizations") {
            return {
              select: vi.fn(() => ({
                eq: vi.fn(() => ({
                  single: vi.fn(async () => ({
                    data: opts.webhookUrl
                      ? {
                          settings: {
                            chat_channel_webhook_url: opts.webhookUrl,
                          },
                        }
                      : { settings: null },
                  })),
                })),
              })),
            };
          }
          if (table === "people") {
            return {
              select: vi.fn(() => ({
                eq: vi.fn(() => ({
                  eq: vi.fn(async () => ({ data: opts.people })),
                })),
              })),
              update: vi.fn((payload: { google_chat_id: string }) => ({
                eq: vi.fn(async (_col: string, id: string) => {
                  updateCalls.push({ id, userId: payload.google_chat_id });
                  return { error: null };
                }),
              })),
            };
          }
          throw new Error(`unexpected table: ${table}`);
        }),
      } as never;
      return { supabase, updateCalls };
    }

    it("returns zero counts when org has no webhook", async () => {
      const { supabase } = buildSupabase({ webhookUrl: null, people: [] });
      const { syncGoogleChatIds } = await importFresh();
      const result = await syncGoogleChatIds(supabase, "org-1");
      expect(result).toEqual({ updated: 0, matched: [], unmatched: [] });
    });

    it("returns zero counts when space has no members", async () => {
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "svc@x";
      process.env.GOOGLE_PRIVATE_KEY = "key";

      const { supabase } = buildSupabase({
        webhookUrl: "https://chat.googleapis.com/v1/spaces/X/messages",
        people: [{ id: "p1", name: "Adil", email: "adil@x" }],
      });

      vi.mocked(fetch).mockResolvedValue({
        ok: true,
        json: async () => ({ memberships: [] }),
      } as Response);

      const { syncGoogleChatIds } = await importFresh();
      const result = await syncGoogleChatIds(supabase, "org-1");

      expect(result.updated).toBe(0);
    });

    it("matches by email, exact name, and fuzzy name", async () => {
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "svc@x";
      process.env.GOOGLE_PRIVATE_KEY = "key";

      const { supabase, updateCalls } = buildSupabase({
        webhookUrl: "https://chat.googleapis.com/v1/spaces/X/messages",
        people: [
          { id: "p1", name: "Adil Malik", email: "adil@x" },
          { id: "p2", name: "Maryam Saba", email: null },
          { id: "p3", name: "Hammad Mushtaq", email: null },
          { id: "p4", name: "Stranger", email: null },
        ],
      });

      vi.mocked(fetch).mockResolvedValue({
        ok: true,
        json: async () => ({
          memberships: [
            {
              member: {
                type: "HUMAN",
                name: "users/email-match",
                displayName: "Adil M",
                email: "adil@x",
              },
            },
            {
              member: {
                type: "HUMAN",
                name: "users/name-match",
                displayName: "Maryam Saba",
                email: "",
              },
            },
            {
              member: {
                type: "HUMAN",
                name: "users/fuzzy-match",
                displayName: "Muhammad Hammad Mushtaq",
                email: "",
              },
            },
          ],
        }),
      } as Response);

      const { syncGoogleChatIds } = await importFresh();
      const result = await syncGoogleChatIds(supabase, "org-1");

      expect(result.updated).toBe(3);
      expect(result.matched).toEqual([
        "Adil Malik",
        "Maryam Saba",
        "Hammad Mushtaq",
      ]);
      expect(result.unmatched).toEqual(["Stranger"]);

      const byPerson = Object.fromEntries(
        updateCalls.map((c) => [c.id, c.userId]),
      );
      expect(byPerson["p1"]).toBe("users/email-match");
      expect(byPerson["p2"]).toBe("users/name-match");
      expect(byPerson["p3"]).toBe("users/fuzzy-match");
    });

    it("returns zero counts when no people exist in the org", async () => {
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "svc@x";
      process.env.GOOGLE_PRIVATE_KEY = "key";

      const { supabase } = buildSupabase({
        webhookUrl: "https://chat.googleapis.com/v1/spaces/X/messages",
        people: [],
      });

      vi.mocked(fetch).mockResolvedValue({
        ok: true,
        json: async () => ({
          memberships: [
            {
              member: {
                type: "HUMAN",
                name: "users/1",
                displayName: "X",
                email: "x@x",
              },
            },
          ],
        }),
      } as Response);

      const { syncGoogleChatIds } = await importFresh();
      const result = await syncGoogleChatIds(supabase, "org-1");
      expect(result.updated).toBe(0);
    });
  });

  describe("notifyPerson", () => {
    it("posts to the person's webhook when one exists", async () => {
      vi.mocked(fetch).mockResolvedValue({ ok: true } as Response);
      const supabase = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(async () => ({
                data: { chat_webhook_url: "https://hook" },
              })),
            })),
          })),
        })),
      };

      const { notifyPerson } = await importFresh();
      await notifyPerson(supabase as never, "p1", "hi");

      expect(fetch).toHaveBeenCalledWith("https://hook", expect.any(Object));
    });

    it("does nothing when the person has no webhook", async () => {
      const supabase = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(async () => ({ data: { chat_webhook_url: null } })),
            })),
          })),
        })),
      };

      const { notifyPerson } = await importFresh();
      await notifyPerson(supabase as never, "p1", "hi");
      expect(fetch).not.toHaveBeenCalled();
    });
  });
});
