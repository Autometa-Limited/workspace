import { describe, it, expect, vi, beforeEach } from "vitest";

// Protected-route guarantee for PRIVATE pages.
//
// A "Private" page lives in the creator's Private section — teamspace_id null
// the whole way up the chain. getWorkspacePage must return null for anyone who
// isn't the creator (and isn't an org_owner), which is what the /workspace/[id]
// route turns into the 403 PageAccessDenied screen. These tests pin that gate:
//   • non-owner, not the creator        → null  (→ 403)
//   • the creator                       → page  (allowed)
//   • org_owner (admin override)        → page  (allowed)

vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...a: unknown[]) => unknown>(fn: T) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));
vi.mock("@/lib/migration-flags", () => ({
  // WORKSPACE_READ_PAGE_BLOCKS off → getWorkspacePage returns the row as-is.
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
import { getCurrentUserForOrg } from "@/lib/data/common";
import { getWorkspacePage } from "@/lib/actions/workspace";

const ORG = "org-1";
const PAGE_ID = "priv-1";
const CREATOR = "creator-1";

// A private page: no teamspace anywhere up the chain.
const PRIVATE_PAGE = {
  id: PAGE_ID,
  org_id: ORG,
  parent_id: null,
  teamspace_id: null,
  created_by: CREATOR,
  page_type: "page",
  content: [],
  content_after: [],
};
const CHAIN = [
  { id: PAGE_ID, parent_id: null, teamspace_id: null, created_by: CREATOR },
];

// Mock client: workspace_pages fetch (select→eq→eq→single), the
// get_page_ancestors RPC, and an empty page_permissions lookup (no explicit
// grants → fall through to the teamspace/creator ACL).
function makeClient() {
  const workspacePages = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: PRIVATE_PAGE, error: null }),
  };
  const pagePermissions = {
    select: vi.fn().mockReturnThis(),
    in: vi.fn().mockResolvedValue({ data: [], error: null }),
  };
  return {
    from: vi.fn((table: string) =>
      table === "page_permissions" ? pagePermissions : workspacePages,
    ),
    rpc: vi.fn().mockResolvedValue({ data: CHAIN, error: null }),
  };
}

describe("getWorkspacePage — private-page protected route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createAdminClient).mockResolvedValue(makeClient() as never);
  });

  it("denies a non-owner member who isn't the creator (→ 403)", async () => {
    vi.mocked(getCurrentUserForOrg).mockResolvedValue({
      id: "member-1",
      role: "member",
      team_ids: [],
    } as never);
    expect(await getWorkspacePage(PAGE_ID, ORG)).toBeNull();
  });

  it("allows the creator to open their own private page", async () => {
    vi.mocked(getCurrentUserForOrg).mockResolvedValue({
      id: CREATOR,
      role: "member",
      team_ids: [],
    } as never);
    const page = await getWorkspacePage(PAGE_ID, ORG);
    expect(page).not.toBeNull();
    expect(page?.id).toBe(PAGE_ID);
  });

  it("allows an org_owner (admin override)", async () => {
    vi.mocked(getCurrentUserForOrg).mockResolvedValue({
      id: "owner-1",
      role: "org_owner",
      team_ids: [],
    } as never);
    const page = await getWorkspacePage(PAGE_ID, ORG);
    expect(page).not.toBeNull();
    expect(page?.id).toBe(PAGE_ID);
  });
});
