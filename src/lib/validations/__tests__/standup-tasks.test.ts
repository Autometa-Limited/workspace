import { describe, it, expect } from "vitest";
import {
  BlockerPrioritySchema,
  StandupTaskInputSchema,
  StandaloneBlockerInputSchema,
  StandupKpiInputSchema,
  CreateStandupWithTasksSchema,
} from "../standup-tasks";

const uuid = () => "11111111-1111-4111-8111-111111111111";

describe("BlockerPrioritySchema", () => {
  it("accepts every declared priority", () => {
    for (const p of ["critical", "high", "medium", "low"]) {
      expect(BlockerPrioritySchema.parse(p)).toBe(p);
    }
  });

  it("rejects unknown priorities", () => {
    expect(() => BlockerPrioritySchema.parse("urgent")).toThrow();
  });
});

describe("StandupTaskInputSchema", () => {
  it("requires task_id as UUID", () => {
    expect(() => StandupTaskInputSchema.parse({})).toThrow();
    expect(() =>
      StandupTaskInputSchema.parse({ task_id: "not-uuid" }),
    ).toThrow();
  });

  it("defaults worked_yesterday and working_today to false", () => {
    const parsed = StandupTaskInputSchema.parse({ task_id: uuid() });
    expect(parsed.worked_yesterday).toBe(false);
    expect(parsed.working_today).toBe(false);
  });

  it("rejects comment longer than 1000 chars", () => {
    expect(() =>
      StandupTaskInputSchema.parse({
        task_id: uuid(),
        comment: "a".repeat(1001),
      }),
    ).toThrow();
  });

  it("requires blocker_title when new_status is 'blocked'", () => {
    expect(() =>
      StandupTaskInputSchema.parse({
        task_id: uuid(),
        new_status: "blocked",
      }),
    ).toThrow(/blocker title is required/i);
  });

  it("accepts blocked status when blocker_title is provided", () => {
    expect(() =>
      StandupTaskInputSchema.parse({
        task_id: uuid(),
        new_status: "blocked",
        blocker_title: "Waiting on API key",
      }),
    ).not.toThrow();
  });

  it("allows other statuses without a blocker_title", () => {
    expect(() =>
      StandupTaskInputSchema.parse({
        task_id: uuid(),
        new_status: "in_progress",
      }),
    ).not.toThrow();
  });

  it("rejects blocker_title longer than 200 chars", () => {
    expect(() =>
      StandupTaskInputSchema.parse({
        task_id: uuid(),
        new_status: "blocked",
        blocker_title: "a".repeat(201),
      }),
    ).toThrow();
  });

  it("rejects blocker_description longer than 2000 chars", () => {
    expect(() =>
      StandupTaskInputSchema.parse({
        task_id: uuid(),
        new_status: "blocked",
        blocker_title: "x",
        blocker_description: "a".repeat(2001),
      }),
    ).toThrow();
  });
});

describe("StandaloneBlockerInputSchema", () => {
  it("requires a non-empty title", () => {
    expect(() => StandaloneBlockerInputSchema.parse({})).toThrow();
    expect(() => StandaloneBlockerInputSchema.parse({ title: "" })).toThrow();
  });

  it("rejects title longer than 200 chars", () => {
    expect(() =>
      StandaloneBlockerInputSchema.parse({ title: "a".repeat(201) }),
    ).toThrow();
  });

  it("defaults priority to 'medium'", () => {
    expect(
      StandaloneBlockerInputSchema.parse({ title: "Need review" }).priority,
    ).toBe("medium");
  });

  it("rejects description longer than 2000 chars", () => {
    expect(() =>
      StandaloneBlockerInputSchema.parse({
        title: "x",
        description: "a".repeat(2001),
      }),
    ).toThrow();
  });
});

describe("StandupKpiInputSchema", () => {
  it("requires kpi_id and value", () => {
    expect(() => StandupKpiInputSchema.parse({})).toThrow();
    expect(() => StandupKpiInputSchema.parse({ kpi_id: uuid() })).toThrow(
      /value is required/i,
    );
  });

  it("rejects non-UUID kpi_id", () => {
    expect(() =>
      StandupKpiInputSchema.parse({ kpi_id: "bad", value: 10 }),
    ).toThrow();
  });

  it("rejects notes longer than 500 chars", () => {
    expect(() =>
      StandupKpiInputSchema.parse({
        kpi_id: uuid(),
        value: 5,
        notes: "a".repeat(501),
      }),
    ).toThrow();
  });

  it("accepts a valid payload", () => {
    expect(() =>
      StandupKpiInputSchema.parse({
        kpi_id: uuid(),
        value: 42,
        notes: "Great day",
      }),
    ).not.toThrow();
  });
});

describe("CreateStandupWithTasksSchema", () => {
  it("accepts an empty object (everything optional)", () => {
    expect(() => CreateStandupWithTasksSchema.parse({})).not.toThrow();
  });

  it("accepts mood between 1 and 5", () => {
    expect(() => CreateStandupWithTasksSchema.parse({ mood: 3 })).not.toThrow();
  });

  it("rejects mood below 1 or above 5", () => {
    expect(() => CreateStandupWithTasksSchema.parse({ mood: 0 })).toThrow();
    expect(() => CreateStandupWithTasksSchema.parse({ mood: 6 })).toThrow();
  });

  it("rejects yesterday/today/notes longer than 2000 chars", () => {
    expect(() =>
      CreateStandupWithTasksSchema.parse({ yesterday: "a".repeat(2001) }),
    ).toThrow();
    expect(() =>
      CreateStandupWithTasksSchema.parse({ today: "a".repeat(2001) }),
    ).toThrow();
    expect(() =>
      CreateStandupWithTasksSchema.parse({ notes: "a".repeat(2001) }),
    ).toThrow();
  });

  it("accepts nested tasks, new_blockers, and kpi_measurements arrays", () => {
    expect(() =>
      CreateStandupWithTasksSchema.parse({
        tasks: [{ task_id: uuid() }],
        new_blockers: [{ title: "Blocker A" }],
        kpi_measurements: [{ kpi_id: uuid(), value: 10 }],
      }),
    ).not.toThrow();
  });

  it("propagates refinement errors from nested task blocker rule", () => {
    expect(() =>
      CreateStandupWithTasksSchema.parse({
        tasks: [
          {
            task_id: uuid(),
            new_status: "blocked",
            // missing blocker_title → refinement should fail
          },
        ],
      }),
    ).toThrow();
  });
});
