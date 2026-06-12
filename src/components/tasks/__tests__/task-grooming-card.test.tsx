// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

import { TaskGroomingCard } from "../task-grooming-card";
import type { TaskGrooming } from "@/lib/types/tasks";

const groomed: TaskGrooming = {
  verdict: "needs_grooming",
  decision: "Human-led only",
  summary: "Missing **acceptance criteria** and golden path.",
  checked_at: new Date().toISOString(),
  checked_by: "p1",
};

describe("TaskGroomingCard", () => {
  it("renders nothing until first groomed", () => {
    const { container } = render(<TaskGroomingCard grooming={null} />);
    expect(container.firstChild).toBeNull();
  });

  it("shows the verdict label, decision and summary", () => {
    render(<TaskGroomingCard grooming={groomed} />);
    expect(screen.getByTestId("task-grooming")).toBeTruthy();
    expect(screen.getByText(/needs grooming/i)).toBeTruthy();
    expect(screen.getByText(/human-led only/i)).toBeTruthy();
    // Markdown summary renders (bold node present).
    expect(screen.getByText("acceptance criteria")).toBeTruthy();
    expect(screen.getByText(/groomed by ai/i)).toBeTruthy();
  });

  it("maps the 'ready' verdict to its label", () => {
    render(
      <TaskGroomingCard
        grooming={{ ...groomed, verdict: "ready", decision: "" }}
      />,
    );
    expect(screen.getByText(/ready for execution/i)).toBeTruthy();
    // Empty decision is omitted.
    expect(screen.queryByText(/execution decision:/i)).toBeNull();
  });
});
