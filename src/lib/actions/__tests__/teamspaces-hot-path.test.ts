import { describe, it, expect, vi, beforeEach } from "vitest";

// HOT PATH: getTeamspaces runs on every sidebar render. It now fetches the
// teamspaces in parallel with getCurrentUser (one fewer serial cross-region
// hop). These tests pin the visibility filtering it performs on the result —
// the behaviour that must survive the refactor.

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
import { getTeamspaces } from "@/lib/actions/workspace";

type Resp = { data?: unknown; error?: unknown };
function makeAdmin(byTable: Record<string, Resp>) {
  function builder(table: string) {
    const resp = byTable[table] ?? { data: [] };
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order", "is", "in"]) {
      chain[m] = () => chain;
    }
    chain.then = (r: (v: Resp) => unknown) => r(resp);
    return chain;
  }
  return { from: (t: string) => builder(t) };
}

// One teamspace of each visibility mode.
const TEAMSPACES = [
  { id: "ts-pub", visibility: "public", created_by: "someone", team_id: null, position: 1 },
  { id: "ts-priv", visibility: "private", created_by: "creator-x", team_id: null, position: 2 },
  { id: "ts-team", visibility: "team", created_by: "someone", team_id: "team-A", position: 3 },
  { id: "ts-mem", visibility: "members", created_by: "someone", team_id: null, position: 4 },
];

beforeEach(() => vi.clearAllMocks());

describe("getTeamspaces — visibility filtering (hot path)", () => {
  it("org_owner sees every teamspace (admin override)", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "owner-1",
      role: "org_owner",
      team_ids: [],
    } as never);
    vi.mocked(createAdminClient).mockResolvedValue(
      makeAdmin({
        workspace_teamspaces: { data: TEAMSPACES },
        workspace_teamspace_members: { data: [] },
      }) as never,
    );

    const result = await getTeamspaces("org-1");
    expect(result.map((t) => t.id).sort()).toEqual(
      ["ts-mem", "ts-priv", "ts-pub", "ts-team"].sort(),
    );
  });

  it("member sees public, their-team, own-private, and explicitly-shared members spaces", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "creator-x", // owns ts-priv
      role: "member",
      team_ids: ["team-A"], // in ts-team's team
    } as never);
    vi.mocked(createAdminClient).mockResolvedValue(
      makeAdmin({
        workspace_teamspaces: { data: TEAMSPACES },
        // explicitly added to ts-mem, no expiry
        workspace_teamspace_members: {
          data: [{ teamspace_id: "ts-mem", expires_at: null }],
        },
      }) as never,
    );

    const result = await getTeamspaces("org-1");
    expect(result.map((t) => t.id).sort()).toEqual(
      ["ts-mem", "ts-priv", "ts-pub", "ts-team"].sort(),
    );
  });

  it("member without team/membership sees only public", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "outsider",
      role: "member",
      team_ids: [],
    } as never);
    vi.mocked(createAdminClient).mockResolvedValue(
      makeAdmin({
        workspace_teamspaces: { data: TEAMSPACES },
        workspace_teamspace_members: { data: [] },
      }) as never,
    );

    const result = await getTeamspaces("org-1");
    expect(result.map((t) => t.id)).toEqual(["ts-pub"]);
  });

  it("an EXPIRED members-row does not grant visibility", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "outsider",
      role: "member",
      team_ids: [],
    } as never);
    vi.mocked(createAdminClient).mockResolvedValue(
      makeAdmin({
        workspace_teamspaces: { data: TEAMSPACES },
        workspace_teamspace_members: {
          data: [{ teamspace_id: "ts-mem", expires_at: "2000-01-01T00:00:00Z" }],
        },
      }) as never,
    );

    const result = await getTeamspaces("org-1");
    expect(result.map((t) => t.id)).toEqual(["ts-pub"]); // ts-mem excluded
  });
});
