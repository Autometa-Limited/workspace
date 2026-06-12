import { describe, it, expect, vi, beforeEach } from "vitest";

const { createAdminClientMock, getCurrentUserForOrgMock, revalidatePathMock } =
  vi.hoisted(() => ({
    createAdminClientMock: vi.fn(),
    getCurrentUserForOrgMock: vi.fn(),
    revalidatePathMock: vi.fn(),
  }));

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: createAdminClientMock,
  createClient: vi.fn(),
}));
vi.mock("@/lib/actions/user", () => ({
  getCurrentUserForOrg: getCurrentUserForOrgMock,
}));
vi.mock("@/lib/data/common", () => ({ getCurrentUser: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));

import { saveOrgTeamModules, saveOrgHats } from "../organizations";

// Chainable Supabase mock. One response per table for reads (.single()), and
// it records .update() payloads so tests can assert what was persisted.
type Resp = { data?: unknown; error?: unknown };
function makeSupabase(
  byTable: Record<string, Resp>,
  captured?: { table: string; payload: Record<string, unknown> }[],
) {
  function builder(table: string) {
    const resp: Resp = byTable[table] ?? { data: null, error: null };
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "order", "limit", "delete"]) {
      chain[m] = () => chain;
    }
    chain.update = (payload: Record<string, unknown>) => {
      captured?.push({ table, payload });
      return chain;
    };
    chain.single = async () => resp;
    chain.maybeSingle = async () => resp;
    chain.then = (resolve: (v: Resp) => unknown) => resolve(resp);
    return chain;
  }
  return { from: (t: string) => builder(t) };
}

const owner = { id: "p1", role: "org_owner" };
const member = { id: "p2", role: "member" };

beforeEach(() => {
  createAdminClientMock.mockReset();
  getCurrentUserForOrgMock.mockReset();
  revalidatePathMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("saveOrgTeamModules", () => {
  it("rejects when not signed in", async () => {
    getCurrentUserForOrgMock.mockResolvedValue(null);
    const res = await saveOrgTeamModules("o1", {});
    expect(res).toEqual({ ok: false, error: "Not signed in" });
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("rejects a non-owner", async () => {
    getCurrentUserForOrgMock.mockResolvedValue(member);
    const res = await saveOrgTeamModules("o1", { t1: ["Hats"] });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/only org owners/i);
  });

  it("persists a clean map, dropping empty teams + de-duping keys", async () => {
    getCurrentUserForOrgMock.mockResolvedValue(owner);
    const captured: { table: string; payload: Record<string, unknown> }[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase({ organizations: { data: { settings: {} }, error: null } }, captured),
    );
    const res = await saveOrgTeamModules("o1", {
      __org__: ["Hats", "Hats"], // dupe collapses
      t1: ["Delivery"],
      t2: [], // empty team dropped
    });
    expect(res.ok).toBe(true);
    const payload = captured.find((c) => c.table === "organizations")
      ?.payload.settings as { teamModules: Record<string, string[]> };
    expect(payload.teamModules.__org__).toEqual(["Hats"]);
    expect(payload.teamModules.t1).toEqual(["Delivery"]);
    expect(payload.teamModules.t2).toBeUndefined();
  });

  it("preserves other settings keys when writing teamModules", async () => {
    getCurrentUserForOrgMock.mockResolvedValue(owner);
    const captured: { table: string; payload: Record<string, unknown> }[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase(
        { organizations: { data: { settings: { aliases: { Sprints: "Epics" } } }, error: null } },
        captured,
      ),
    );
    await saveOrgTeamModules("o1", { t1: ["Hats"] });
    const settings = captured[0].payload.settings as Record<string, unknown>;
    expect(settings.aliases).toEqual({ Sprints: "Epics" });
    expect(settings.teamModules).toEqual({ t1: ["Hats"] });
  });
});

describe("saveOrgHats", () => {
  it("rejects a non-owner", async () => {
    getCurrentUserForOrgMock.mockResolvedValue(member);
    const res = await saveOrgHats("o1", [], {});
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/only org owners/i);
  });

  it("cleans hats: trims, drops blanks/keyless, de-dupes by key", async () => {
    getCurrentUserForOrgMock.mockResolvedValue(owner);
    const captured: { table: string; payload: Record<string, unknown> }[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase({ organizations: { data: { settings: {} }, error: null } }, captured),
    );
    await saveOrgHats(
      "o1",
      [
        { key: "product_owner", label: "  Product Owner  " }, // trimmed
        { key: "", label: "No key" }, // dropped (no key)
        { key: "qa", label: "" }, // dropped (no label)
        { key: "product_owner", label: "Dupe" }, // dropped (dupe key)
        { key: "tech_lead", label: "Tech Lead" },
      ],
      {},
    );
    const settings = captured[0].payload.settings as {
      hats: { key: string; label: string }[];
    };
    expect(settings.hats).toEqual([
      { key: "product_owner", label: "Product Owner" },
      { key: "tech_lead", label: "Tech Lead" },
    ]);
  });

  it("drops teams whose override list cleans to empty", async () => {
    getCurrentUserForOrgMock.mockResolvedValue(owner);
    const captured: { table: string; payload: Record<string, unknown> }[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase({ organizations: { data: { settings: {} }, error: null } }, captured),
    );
    await saveOrgHats(
      "o1",
      [{ key: "po", label: "PO" }],
      {
        t1: [{ key: "lead", label: "Lead" }],
        t2: [{ key: "", label: "" }], // cleans to empty → team dropped
      },
    );
    const settings = captured[0].payload.settings as {
      teamHats: Record<string, unknown>;
    };
    expect(settings.teamHats.t1).toEqual([{ key: "lead", label: "Lead" }]);
    expect(settings.teamHats.t2).toBeUndefined();
  });

  it("an empty org list persists as [] (caller falls back to defaults)", async () => {
    getCurrentUserForOrgMock.mockResolvedValue(owner);
    const captured: { table: string; payload: Record<string, unknown> }[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase({ organizations: { data: { settings: {} }, error: null } }, captured),
    );
    const res = await saveOrgHats("o1", [], {});
    expect(res.ok).toBe(true);
    const settings = captured[0].payload.settings as { hats: unknown[] };
    expect(settings.hats).toEqual([]);
  });
});
