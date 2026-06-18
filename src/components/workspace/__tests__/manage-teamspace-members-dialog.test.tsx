// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// ManageTeamspaceMembersDialog now wraps the Notion-style TeamspaceSettingsPanel
// (General / Members / Security). On open it loads the teamspace (name +
// visibility via listOrgTeamspaces), its members (getTeamspaceMembers, now with
// teamspace `role` + `org_role`), and addable org people (getWorkspaceOrgPeople).
// Members can be added/removed and have their role changed.

const getTeamspaceMembers = vi.fn();
const getWorkspaceOrgPeople = vi.fn();
const listOrgTeamspaces = vi.fn();
const addTeamspaceMember = vi.fn();
const removeTeamspaceMember = vi.fn();
const setTeamspaceMemberRole = vi.fn();
const updateTeamspace = vi.fn();

vi.mock("@/lib/actions/workspace", () => ({
  getTeamspaceMembers: (...a: unknown[]) => getTeamspaceMembers(...a),
  getWorkspaceOrgPeople: (...a: unknown[]) => getWorkspaceOrgPeople(...a),
  listOrgTeamspaces: (...a: unknown[]) => listOrgTeamspaces(...a),
  addTeamspaceMember: (...a: unknown[]) => addTeamspaceMember(...a),
  removeTeamspaceMember: (...a: unknown[]) => removeTeamspaceMember(...a),
  setTeamspaceMemberRole: (...a: unknown[]) => setTeamspaceMemberRole(...a),
  updateTeamspace: (...a: unknown[]) => updateTeamspace(...a),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import { ManageTeamspaceMembersDialog } from "../manage-teamspace-members-dialog";

const MEMBERS = [
  {
    person_id: "m1",
    name: "Grace Hopper",
    email: "grace@x.com",
    avatar_url: null,
    role: "owner",
    org_role: "org_owner",
  },
];

const ORG_PEOPLE = [
  { id: "m1", name: "Grace Hopper", email: "grace@x.com", avatar_url: null },
  { id: "p2", name: "Katherine Johnson", email: "kat@x.com", avatar_url: null },
];

function renderDialog() {
  return render(
    <ManageTeamspaceMembersDialog
      open
      onOpenChange={vi.fn()}
      teamspaceId="ts-1"
      teamspaceName="Engineering"
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getTeamspaceMembers.mockResolvedValue(MEMBERS);
  getWorkspaceOrgPeople.mockResolvedValue(ORG_PEOPLE);
  listOrgTeamspaces.mockResolvedValue([
    { id: "ts-1", name: "Engineering", visibility: "members" },
  ]);
  addTeamspaceMember.mockResolvedValue(true);
  removeTeamspaceMember.mockResolvedValue(true);
  setTeamspaceMemberRole.mockResolvedValue(true);
  updateTeamspace.mockResolvedValue(true);
});

describe("ManageTeamspaceMembersDialog (teamspace settings)", () => {
  it("renders the member with role + workspace-owner badge, and the three tabs", async () => {
    renderDialog();

    expect(await screen.findByText("Grace Hopper")).toBeTruthy();
    // Org-owner badge.
    expect(screen.getByText("Workspace owner")).toBeTruthy();
    // Teamspace role label (member is an owner).
    expect(screen.getByText("Teamspace owner")).toBeTruthy();
    // Tabs present.
    expect(screen.getByText("General")).toBeTruthy();
    expect(screen.getByText("Security")).toBeTruthy();
  });

  it("'Add members' reveals org people not already in the teamspace", async () => {
    renderDialog();
    await screen.findByText("Grace Hopper");

    fireEvent.click(screen.getByRole("button", { name: /Add members/i }));

    // Katherine (p2) is not a member yet → shows as a candidate.
    expect(await screen.findByText("Katherine Johnson")).toBeTruthy();
  });

  it("adds a candidate via addTeamspaceMember", async () => {
    renderDialog();
    await screen.findByText("Grace Hopper");
    fireEvent.click(screen.getByRole("button", { name: /Add members/i }));
    const candidate = await screen.findByText("Katherine Johnson");
    fireEvent.click(candidate);

    await waitFor(() =>
      expect(addTeamspaceMember).toHaveBeenCalledWith("ts-1", "p2"),
    );
  });
});
