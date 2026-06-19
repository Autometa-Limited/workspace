import { describe, it, expect, vi, beforeEach } from "vitest";

// A non-owner member may delete/archive only content they created themselves
// (workspace_pages.created_by === their id). The org_owner deletes anything.
// Owner-authored content — and seeded/legacy NULL-author content, which
// belongs to the workspace — is protected from members. These tests pin the
// blocked paths (the security guarantee): deletePage / deleteRow / archivePage
// all return false for a member acting on content they didn't create.

vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...a: unknown[]) => unknown>(fn: T) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));
vi.mock("@/lib/migration-flags", () => ({
  isFlagEnabled: vi.fn().mockResolvedValue(false),
  trackMigrationCall: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(),
  createClient: vi.fn(),
}));
vi.mock("@/lib/data/common", () => ({
  getCurrentUser: vi.fn(),
  getCurrentUserForOrg: vi.fn(),
}));
vi.mock("@/lib/workspace/notify", () => ({
  createNotification: vi.fn(),
  sendWorkspaceAlert: vi.fn(),
}));

import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/common";
import { deletePage, deleteRow, archivePage } from "@/lib/actions/workspace";

// resolvePageOrgId uses .single() → org_id; canMutatePageByAuthor uses
// .maybeSingle() → created_by. One workspace_pages stub serves both.
function clientWithAuthor(createdBy: string | null) {
  const wp = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: { org_id: "org-1" }, error: null }),
    maybeSingle: vi
      .fn()
      .mockResolvedValue({ data: { created_by: createdBy }, error: null }),
    update: vi.fn().mockReturnThis(),
  };
  return { from: vi.fn(() => wp) };
}

const MEMBER = { id: "member-1", role: "member", org_id: "org-1" };

describe("workspace delete/archive author gate (member)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("blocks a member from deleting an owner-authored page", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(MEMBER as never);
    vi.mocked(createAdminClient).mockResolvedValue(
      clientWithAuthor("owner-1") as never,
    );
    expect(await deletePage("p1")).toBe(false);
  });

  it("blocks a member from deleting a NULL-author (seeded) page", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(MEMBER as never);
    vi.mocked(createAdminClient).mockResolvedValue(
      clientWithAuthor(null) as never,
    );
    expect(await deletePage("p1")).toBe(false);
  });

  it("blocks a member from archiving an owner-authored page", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(MEMBER as never);
    vi.mocked(createAdminClient).mockResolvedValue(
      clientWithAuthor("owner-1") as never,
    );
    expect(await archivePage("p1")).toBe(false);
  });

  it("blocks a member from deleting an owner-authored row", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(MEMBER as never);
    vi.mocked(createAdminClient).mockResolvedValue(
      clientWithAuthor("owner-1") as never,
    );
    expect(await deleteRow("r1")).toBe(false);
  });
});
