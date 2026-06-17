// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// ManageTeamspaceMembersDialog manages the explicit member list of an existing
// teamspace. On open it serially loads current members (getTeamspaceMembers),
// addable org people (getWorkspaceOrgPeople), and pending invites
// (getTeamspacePendingInvites). It can add/remove people, invite by email, and
// cancel invites. The "Add by email" input/button calls
// inviteTeamspaceMemberByEmail; on status "invited" it refreshes the pending
// invites list, on "added" it refreshes the members list.
//
// Server actions are mocked so the component renders without network/auth, and
// `toast` (sonner) is stubbed since it expects a portal/provider.

const getTeamspaceMembers = vi.fn();
const getWorkspaceOrgPeople = vi.fn();
const getTeamspacePendingInvites = vi.fn();
const addTeamspaceMember = vi.fn();
const removeTeamspaceMember = vi.fn();
const inviteTeamspaceMemberByEmail = vi.fn();
const cancelTeamspaceInvite = vi.fn();

vi.mock("@/lib/actions/workspace", () => ({
  getTeamspaceMembers: (...a: unknown[]) => getTeamspaceMembers(...a),
  getWorkspaceOrgPeople: (...a: unknown[]) => getWorkspaceOrgPeople(...a),
  getTeamspacePendingInvites: (...a: unknown[]) =>
    getTeamspacePendingInvites(...a),
  addTeamspaceMember: (...a: unknown[]) => addTeamspaceMember(...a),
  removeTeamspaceMember: (...a: unknown[]) => removeTeamspaceMember(...a),
  inviteTeamspaceMemberByEmail: (...a: unknown[]) =>
    inviteTeamspaceMemberByEmail(...a),
  cancelTeamspaceInvite: (...a: unknown[]) => cancelTeamspaceInvite(...a),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { ManageTeamspaceMembersDialog } from "../manage-teamspace-members-dialog";

const MEMBERS = [
  {
    person_id: "m1",
    name: "Grace Hopper",
    email: "grace@x.com",
    avatar_url: null,
  },
];

const ORG_PEOPLE = [
  { id: "m1", name: "Grace Hopper", email: "grace@x.com", avatar_url: null },
  { id: "p2", name: "Katherine Johnson", email: "kat@x.com", avatar_url: null },
];

const INVITES = [
  { id: "inv1", email: "pending@x.com", created_at: "2026-06-01T00:00:00Z" },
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
  getTeamspacePendingInvites.mockResolvedValue(INVITES);
  inviteTeamspaceMemberByEmail.mockResolvedValue({ status: "invited" });
});

describe("ManageTeamspaceMembersDialog", () => {
  it("renders current members and pending invites on open", async () => {
    renderDialog();

    // Current member loads.
    expect(await screen.findByText("Grace Hopper")).toBeTruthy();

    // Pending invites section + the pending email with its pending badge.
    expect(await screen.findByText("Pending invites")).toBeTruthy();
    expect(screen.getByText("pending@x.com")).toBeTruthy();
    expect(screen.getByText("Invited · pending")).toBeTruthy();

    // Addable candidate (not already a member) shows in the Add people list.
    expect(screen.getByText("Katherine Johnson")).toBeTruthy();
  });

  it("invites by email and refreshes pending invites on status 'invited'", async () => {
    // After the invite, the refreshed pending list includes the new invite.
    getTeamspacePendingInvites
      .mockResolvedValueOnce(INVITES) // initial load
      .mockResolvedValueOnce([
        ...INVITES,
        { id: "inv2", email: "newbie@x.com", created_at: "2026-06-17T00:00:00Z" },
      ]);

    renderDialog();
    await screen.findByText("Grace Hopper");

    const input = screen.getByPlaceholderText(
      "name@example.com",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "newbie@x.com" } });

    const inviteBtn = screen.getByRole("button", { name: "Invite" });
    expect(inviteBtn.hasAttribute("disabled")).toBe(false);
    fireEvent.click(inviteBtn);

    await waitFor(() =>
      expect(inviteTeamspaceMemberByEmail).toHaveBeenCalledWith(
        "ts-1",
        "newbie@x.com",
      ),
    );

    // Pending invites re-fetched (initial + refresh) and the new invite shows.
    await waitFor(() =>
      expect(getTeamspacePendingInvites).toHaveBeenCalledTimes(2),
    );
    expect(await screen.findByText("newbie@x.com")).toBeTruthy();
  });

  it("invites by email and refreshes members on status 'added'", async () => {
    inviteTeamspaceMemberByEmail.mockResolvedValue({ status: "added" });
    getTeamspaceMembers
      .mockResolvedValueOnce(MEMBERS) // initial load
      .mockResolvedValueOnce([
        ...MEMBERS,
        {
          person_id: "p2",
          name: "Katherine Johnson",
          email: "kat@x.com",
          avatar_url: null,
        },
      ]);

    renderDialog();
    await screen.findByText("Grace Hopper");

    const input = screen.getByPlaceholderText("name@example.com");
    fireEvent.change(input, { target: { value: "kat@x.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));

    await waitFor(() =>
      expect(inviteTeamspaceMemberByEmail).toHaveBeenCalledWith(
        "ts-1",
        "kat@x.com",
      ),
    );
    // Members list refreshed (initial + refresh).
    await waitFor(() =>
      expect(getTeamspaceMembers).toHaveBeenCalledTimes(2),
    );
  });

  it("disables the Invite button while the email field is empty", async () => {
    renderDialog();
    await screen.findByText("Grace Hopper");

    const inviteBtn = screen.getByRole("button", {
      name: "Invite",
    }) as HTMLButtonElement;
    expect(inviteBtn.disabled).toBe(true);
  });
});
