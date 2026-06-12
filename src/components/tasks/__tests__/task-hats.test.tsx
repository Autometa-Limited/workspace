// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const getTaskRoles = vi.fn().mockResolvedValue([]);
const addTaskRole = vi.fn().mockResolvedValue({ success: true });
const removeTaskRole = vi.fn().mockResolvedValue({ success: true });
vi.mock("@/lib/actions/task-roles", () => ({
  getTaskRoles: (...a: unknown[]) => getTaskRoles(...a),
  addTaskRole: (...a: unknown[]) => addTaskRole(...a),
  removeTaskRole: (...a: unknown[]) => removeTaskRole(...a),
}));

import { TaskHats } from "../task-hats";
import { OrgConfigProvider } from "@/contexts/org-config-context";

const people = [{ id: "p1", name: "Asha" }];

beforeEach(() => {
  getTaskRoles.mockClear();
  addTaskRole.mockClear();
});

describe("TaskHats — dynamic hat list", () => {
  it("renders the built-in defaults when the org has no custom hats", async () => {
    render(
      <OrgConfigProvider aliases={{}}>
        <TaskHats taskId="task-1" people={people} />
      </OrgConfigProvider>,
    );
    await waitFor(() =>
      expect(screen.getByText("Product Owner")).toBeTruthy(),
    );
    expect(screen.getByText("Release Approver")).toBeTruthy();
  });

  it("renders a team's override list instead of the defaults", async () => {
    render(
      <OrgConfigProvider
        aliases={{}}
        teamHats={{ t1: [{ key: "tech_lead", label: "Tech Lead" }] }}
      >
        <TaskHats taskId="task-1" teamId="t1" people={people} />
      </OrgConfigProvider>,
    );
    await waitFor(() => expect(screen.getByText("Tech Lead")).toBeTruthy());
    // the default hats are NOT shown for this team
    expect(screen.queryByText("Product Owner")).toBeNull();
  });

  it("assigning a person calls addTaskRole with the hat key", async () => {
    render(
      <OrgConfigProvider
        aliases={{}}
        hats={[{ key: "product_owner", label: "Product Owner" }]}
      >
        <TaskHats taskId="task-1" people={people} />
      </OrgConfigProvider>,
    );
    await waitFor(() =>
      expect(screen.getByText("Product Owner")).toBeTruthy(),
    );
    // the slot's "+ Add" select → pick the person
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "p1" },
    });
    await waitFor(() =>
      expect(addTaskRole).toHaveBeenCalledWith("task-1", "p1", "product_owner"),
    );
  });
});
