import { describe, it, expect } from "vitest";
import { toolDefinitions } from "../index";

// Guards the agent-facing guidance in the create tools: any MCP client (Claude,
// Claude Code, …) reads these descriptions, so they must keep telling the agent
// to ASK about placement and to never supply an org id (it comes from the
// connection). Brittle on purpose — if someone trims the guidance, this fails.
const desc = (name: string) =>
  (toolDefinitions.find((t) => t.name === name)?.description ?? "").toLowerCase();

describe("MCP create-tool guidance — ask first, org from connection", () => {
  it("create_workspace_page: ask which teamspace, warn about strays, org from connection", () => {
    const d = desc("create_workspace_page");
    expect(d).not.toBe("");
    expect(d).toContain("teamspace");
    expect(d).toContain("ask");
    expect(d).toContain("stray");
    expect(d).toContain("connection"); // "org is taken from your connection"
  });

  it("create_database_row: database_id required, ask if unsure, org from connection", () => {
    const d = desc("create_database_row");
    expect(d).toContain("database_id is required");
    expect(d).toContain("ask");
    expect(d).toContain("connection");
  });
});
