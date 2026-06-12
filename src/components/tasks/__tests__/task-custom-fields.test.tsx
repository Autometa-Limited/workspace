// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const setTaskCustomFieldValue = vi.fn().mockResolvedValue(true);
vi.mock("@/lib/actions/pipelines", () => ({
  setTaskCustomFieldValue: (...a: unknown[]) => setTaskCustomFieldValue(...a),
}));

import { TaskCustomFields } from "../task-custom-fields";
import type {
  CustomFieldDefinition,
  TaskCustomFieldValue,
} from "@/lib/types/pipelines";

// Minimal field-definition factory (only the fields the component reads).
function def(p: Partial<CustomFieldDefinition>): CustomFieldDefinition {
  return {
    id: "f1",
    org_id: "o1",
    team_id: "t1",
    pipeline_id: null,
    name: "Field",
    slug: "field",
    field_type: "text",
    options: null,
    position: 1,
    is_required: false,
    show_on_card: false,
    created_at: "2026-01-01",
    ...p,
  } as CustomFieldDefinition;
}

beforeEach(() => setTaskCustomFieldValue.mockClear());

describe("TaskCustomFields", () => {
  it("renders nothing when the team has no fields", () => {
    const { container } = render(
      <TaskCustomFields taskId="task-1" defs={[]} initialValues={[]} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders each field label and pre-fills existing values", () => {
    const defs = [
      def({ id: "f1", name: "Bugs Found", field_type: "number" }),
      def({
        id: "f2",
        name: "Golden Path",
        field_type: "select",
        options: ["Pass", "Fail"],
      }),
    ];
    const values: TaskCustomFieldValue[] = [
      {
        id: "v1",
        task_id: "task-1",
        field_id: "f1",
        value: "3",
        created_at: "2026-01-01",
        updated_at: "2026-01-01",
      },
    ];
    render(
      <TaskCustomFields taskId="task-1" defs={defs} initialValues={values} />,
    );
    expect(screen.getByText("Bugs Found")).toBeTruthy();
    expect(screen.getByText("Golden Path")).toBeTruthy();
    expect((screen.getByDisplayValue("3") as HTMLInputElement).value).toBe("3");
  });

  it("marks required fields with an asterisk", () => {
    render(
      <TaskCustomFields
        taskId="task-1"
        defs={[def({ id: "f1", name: "Version", is_required: true })]}
        initialValues={[]}
      />,
    );
    expect(screen.getByText("*")).toBeTruthy();
  });

  it("persists a text edit on blur via setTaskCustomFieldValue", async () => {
    render(
      <TaskCustomFields
        taskId="task-1"
        defs={[def({ id: "f1", name: "Version", field_type: "text" })]}
        initialValues={[]}
      />,
    );
    const input = screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "v1.2.0" } });
    fireEvent.blur(input);
    await waitFor(() =>
      expect(setTaskCustomFieldValue).toHaveBeenCalledWith(
        "task-1",
        "f1",
        "v1.2.0",
      ),
    );
  });

  it("does not save when the value is unchanged", async () => {
    render(
      <TaskCustomFields
        taskId="task-1"
        defs={[def({ id: "f1", field_type: "text" })]}
        initialValues={[]}
      />,
    );
    const input = screen.getByRole("textbox");
    fireEvent.blur(input); // still empty → no-op
    expect(setTaskCustomFieldValue).not.toHaveBeenCalled();
  });
});
