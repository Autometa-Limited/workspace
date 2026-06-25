import { describe, it, expect } from "vitest";
import {
  resolvePersonalOrgContext,
  isMutatingTool,
  executeTool,
} from "../index";
import type { UserContext } from "../types";

// ---------------------------------------------------------------------------
// Minimal awaitable Supabase stub. Every query in resolvePersonalOrgContext is
// an awaited builder (no .single()), so the chain just needs to be thenable and
// resolve to the per-table response. Supports select/eq/is/in (all no-ops that
// return the chain) so the call shape doesn't matter — only the table does.
// ---------------------------------------------------------------------------
type Resp = { data?: unknown; error?: unknown };
function makeSupabase(byTable: Record<string, Resp>) {
  function builder(table: string) {
    const resp: Resp = byTable[table] ?? { data: null };
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "in", "order", "limit"]) {
      chain[m] = () => chain;
    }
    chain.then = (resolve: (v: Resp) => unknown) => resolve(resp);
    return chain;
  }
  return { from: (t: string) => builder(t) } as never;
}

const AUTH = "auth-user-1";

describe("isMutatingTool", () => {
  it("treats list_/get_/search_ as reads", () => {
    expect(isMutatingTool("list_teamspaces")).toBe(false);
    expect(isMutatingTool("get_workspace_page")).toBe(false);
    expect(isMutatingTool("search_workspace")).toBe(false);
  });
  it("treats everything else as a write", () => {
    expect(isMutatingTool("create_workspace_page")).toBe(true);
    expect(isMutatingTool("update_row_value")).toBe(true);
    expect(isMutatingTool("delete_database_row")).toBe(true);
  });
});

describe("resolvePersonalOrgContext — single org auto-resolves", () => {
  it("uses the only org without needing an org arg", async () => {
    const supabase = makeSupabase({
      people: { data: [{ id: "p-1", role: "org_owner", org_id: "org-1" }] },
      organizations: { data: [{ id: "org-1", slug: "acme", name: "Acme" }] },
      person_teams: { data: [{ team_id: "team-1" }] },
    });
    const res = await resolvePersonalOrgContext(AUTH, null, supabase);
    expect(res).toMatchObject({
      ok: true,
      orgId: "org-1",
      personId: "p-1",
      role: "org_owner",
      teamIds: ["team-1"],
    });
  });
});

describe("resolvePersonalOrgContext — multi-org asks instead of defaulting", () => {
  const multi = {
    people: {
      data: [
        { id: "p-1", role: "org_owner", org_id: "org-1" },
        { id: "p-2", role: "member", org_id: "org-2" },
      ],
    },
    organizations: {
      data: [
        { id: "org-1", slug: "acme", name: "Acme" },
        { id: "org-2", slug: "globex", name: "Globex" },
      ],
    },
    person_teams: { data: [] },
  };

  it("returns an error LISTING the orgs (no silent default) when none is given", async () => {
    const res = await resolvePersonalOrgContext(AUTH, null, makeSupabase(multi));
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("expected ambiguity error");
    expect(res.error).toMatch(/acme/);
    expect(res.error).toMatch(/globex/);
    expect(res.error.toLowerCase()).toContain("ask the user");
  });

  it("resolves the chosen org by slug", async () => {
    const res = await resolvePersonalOrgContext(
      AUTH,
      "globex",
      makeSupabase(multi),
    );
    expect(res).toMatchObject({ ok: true, orgId: "org-2", personId: "p-2" });
  });

  it("resolves the chosen org by id too", async () => {
    const res = await resolvePersonalOrgContext(
      AUTH,
      "org-1",
      makeSupabase(multi),
    );
    expect(res).toMatchObject({ ok: true, orgId: "org-1", personId: "p-1" });
  });

  it("rejects an org the identity doesn't belong to, listing the valid ones", async () => {
    const res = await resolvePersonalOrgContext(
      AUTH,
      "initech",
      makeSupabase(multi),
    );
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("expected rejection");
    expect(res.error).toMatch(/no organization 'initech'/i);
    expect(res.error).toMatch(/acme/);
    expect(res.error).toMatch(/globex/);
  });
});

describe("resolvePersonalOrgContext — no membership", () => {
  it("errors when the identity has no active org", async () => {
    const res = await resolvePersonalOrgContext(
      AUTH,
      null,
      makeSupabase({ people: { data: [] } }),
    );
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("expected error");
    expect(res.error.toLowerCase()).toContain("no active organization");
  });
});

// executeTool's personal-token GUARD branches return before any handler runs,
// so they can be exercised without mocking the workspace handlers' deps.
describe("executeTool — personal token guards", () => {
  const personalCtx = (over: Partial<UserContext> = {}): UserContext => ({
    personId: "",
    orgId: "",
    role: "",
    teamIds: [],
    isPersonal: true,
    authUserId: AUTH,
    ...over,
  });

  it("errors when a personal token carries no identity", async () => {
    const res = await executeTool(
      "list_teamspaces",
      {},
      personalCtx({ authUserId: undefined }),
      makeSupabase({}),
    );
    expect(res.error).toMatch(/missing its identity/i);
  });

  it("rejects a write from a read-only connection before touching the DB", async () => {
    const res = await executeTool(
      "create_workspace_page",
      { title: "X" },
      personalCtx({ scopeLevel: "read_only" }),
      makeSupabase({}),
    );
    expect(res.error).toMatch(/read-only/i);
  });

  it("asks which org (multi-org) instead of running the tool", async () => {
    const res = await executeTool(
      "list_teamspaces",
      {},
      personalCtx(),
      makeSupabase({
        people: {
          data: [
            { id: "p-1", role: "org_owner", org_id: "org-1" },
            { id: "p-2", role: "member", org_id: "org-2" },
          ],
        },
        organizations: {
          data: [
            { id: "org-1", slug: "acme", name: "Acme" },
            { id: "org-2", slug: "globex", name: "Globex" },
          ],
        },
      }),
    );
    expect(res.error).toMatch(/acme/);
    expect(res.error).toMatch(/globex/);
  });
});
