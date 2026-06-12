// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const attachFileToTask = vi.fn();
const removeTaskAttachment = vi.fn().mockResolvedValue({ success: true });
vi.mock("@/lib/actions/tasks", () => ({
  attachFileToTask: (...a: unknown[]) => attachFileToTask(...a),
  removeTaskAttachment: (...a: unknown[]) => removeTaskAttachment(...a),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { TaskAttachments } from "../task-attachments";
import type { TaskAttachment } from "@/lib/types/tasks";

const pdf: TaskAttachment = {
  url: "https://x/brd.pdf",
  name: "brd.pdf",
  mime: "application/pdf",
  size: 2048,
};
const other: TaskAttachment = {
  url: "https://x/notes.txt",
  name: "notes.txt",
  mime: "text/plain",
  size: 100,
};

beforeEach(() => {
  attachFileToTask.mockClear();
  removeTaskAttachment.mockClear();
});

describe("TaskAttachments", () => {
  it("shows the drop zone when empty", () => {
    render(<TaskAttachments taskId="t1" initial={[]} />);
    expect(screen.getByText(/drag a file here/i)).toBeTruthy();
  });

  it("embeds an inline viewer for a PDF attachment", () => {
    const { container } = render(
      <TaskAttachments taskId="t1" initial={[pdf]} />,
    );
    expect(screen.getByText("brd.pdf")).toBeTruthy();
    const iframe = container.querySelector("iframe");
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute("src")).toBe(pdf.url);
  });

  it("does not embed a viewer for a non-PDF attachment", () => {
    const { container } = render(
      <TaskAttachments taskId="t1" initial={[other]} />,
    );
    expect(screen.getByText("notes.txt")).toBeTruthy();
    expect(container.querySelector("iframe")).toBeNull();
  });

  it("removing an attachment calls removeTaskAttachment with its url", async () => {
    render(<TaskAttachments taskId="t1" initial={[pdf]} />);
    fireEvent.click(screen.getByLabelText(/remove attachment/i));
    await waitFor(() =>
      expect(removeTaskAttachment).toHaveBeenCalledWith("t1", pdf.url),
    );
  });

  it("counts the attachments in the header", () => {
    render(<TaskAttachments taskId="t1" initial={[pdf, other]} />);
    expect(screen.getByText(/attachments \(2\)/i)).toBeTruthy();
  });
});
