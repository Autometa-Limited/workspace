import { describe, it, expect, vi, beforeEach } from "vitest";

// createPageComment fans out "someone commented/replied" notifications to the
// page author, the parent-comment author, and every other participant. The
// reads (org slug, parent author, participants) and the per-recipient sends
// were sequential; they're now batched / concurrent. These tests pin the
// notification CONTRACT that must survive the parallelization: the deduped
// recipient set, the right message per recipient, and no self-notify.

const h = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getViewerAccessForPage: vi.fn(),
  createAdminClient: vi.fn(),
  createNotification: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/data/common", () => ({ getCurrentUser: h.getCurrentUser }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: h.createAdminClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock("../notifications", () => ({ createNotification: h.createNotification }));
vi.mock("../workspace", () => ({ getViewerAccessForPage: h.getViewerAccessForPage }));

import { createPageComment } from "../comments";

type Resp = { data?: unknown; error?: unknown };

function makeSupabase(byTable: Record<string, Resp[]>) {
  const q: Record<string, Resp[]> = {};
  for (const [t, rs] of Object.entries(byTable)) q[t] = [...rs];
  const next = (t: string): Resp =>
    q[t]?.length ? (q[t].shift() as Resp) : { data: null };
  function b(table: string) {
    const c: Record<string, unknown> = {};
    for (const m of ["select", "eq", "neq"]) c[m] = () => c;
    c.insert = () => c;
    c.single = async () => next(table);
    c.maybeSingle = async () => next(table);
    c.then = (resolve: (v: Resp) => unknown) => resolve(next(table));
    return c;
  }
  return { from: (t: string) => b(t) };
}

// recipientId → message title, from the createNotification spy.
function notifiedTitles(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const call of h.createNotification.mock.calls) {
    out[call[0] as string] = call[3] as string;
  }
  return out;
}

const COMMENT_ROW = {
  id: "c-new",
  page_id: "page-1",
  author_id: "author",
  content: [{ type: "text", text: "hello" }],
  quoted_text: null,
  parent_comment_id: null,
  resolved: false,
  created_at: "2026-01-01",
  updated_at: "2026-01-01",
  attachments: [],
  block_id: null,
  start_offset: null,
  end_offset: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.getCurrentUser.mockResolvedValue({ id: "author", name: "Alice" });
  h.getViewerAccessForPage.mockResolvedValue("edit");
  h.createNotification.mockResolvedValue(undefined);
});

describe("createPageComment notifications", () => {
  it("notifies page author, parent author (replied), and participants (commented), deduped, no self", async () => {
    const supabase = makeSupabase({
      workspace_pages: [
        {
          data: {
            id: "page-1",
            title: "Spec",
            created_by: "pageAuthor",
            org_id: "org-1",
            parent_id: null,
          },
        },
      ],
      organizations: [{ data: { slug: "acme" } }],
      block_comments: [
        { data: COMMENT_ROW }, // the insert
        { data: { author_id: "parentAuthor" } }, // parent comment author
        {
          data: [
            { author_id: "parentAuthor" }, // dup of parent → deduped
            { author_id: "participant" },
            { author_id: "author" }, // self → excluded
          ],
        },
      ],
    });
    h.createAdminClient.mockResolvedValue(supabase);

    const res = await createPageComment("page-1", "hello", "parent-c");
    expect(res).not.toBeNull();

    const titles = notifiedTitles();
    // Exactly three recipients, deduped, self excluded.
    expect(Object.keys(titles).sort()).toEqual([
      "pageAuthor",
      "parentAuthor",
      "participant",
    ]);
    expect(titles["pageAuthor"]).toContain("commented on");
    expect(titles["parentAuthor"]).toContain("replied to your comment");
    expect(titles["participant"]).toContain("commented on");
    // No self-notify.
    expect(titles["author"]).toBeUndefined();
  });

  it("page author who also wrote the parent comment reads as 'commented' (one notification)", async () => {
    const supabase = makeSupabase({
      workspace_pages: [
        {
          data: {
            id: "page-1",
            title: "Spec",
            created_by: "owner",
            org_id: "org-1",
            parent_id: null,
          },
        },
      ],
      organizations: [{ data: { slug: "acme" } }],
      block_comments: [
        { data: COMMENT_ROW },
        { data: { author_id: "owner" } }, // parent author === page author
        { data: [] },
      ],
    });
    h.createAdminClient.mockResolvedValue(supabase);

    await createPageComment("page-1", "hello", "parent-c");

    const titles = notifiedTitles();
    expect(Object.keys(titles)).toEqual(["owner"]);
    // Page-author branch claimed them first → "commented", not "replied".
    expect(titles["owner"]).toContain("commented on");
    expect(titles["owner"]).not.toContain("replied");
  });

  it("does not notify the page author when they are the commenter", async () => {
    const supabase = makeSupabase({
      workspace_pages: [
        {
          data: {
            id: "page-1",
            title: "Spec",
            created_by: "author", // same as current user
            org_id: "org-1",
            parent_id: null,
          },
        },
      ],
      organizations: [{ data: { slug: "acme" } }],
      block_comments: [{ data: COMMENT_ROW }, { data: [] }],
    });
    h.createAdminClient.mockResolvedValue(supabase);

    await createPageComment("page-1", "hello"); // no parentCommentId

    expect(h.createNotification).not.toHaveBeenCalled();
  });
});
