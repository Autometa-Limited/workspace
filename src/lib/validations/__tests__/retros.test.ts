import { describe, it, expect } from "vitest";
import {
  RetroColumnSchema,
  CreateRetroSchema,
  UpdateRetroSchema,
  AddRetroItemSchema,
  UpdateRetroItemSchema,
  RemoveRetroItemSchema,
  UpdateRetroScoresSchema,
} from "../retros";

const uuid = () => "11111111-1111-4111-8111-111111111111";

describe("RetroColumnSchema", () => {
  it("accepts each declared column", () => {
    for (const c of ["what_went_well", "what_didnt_go_well", "action_items"]) {
      expect(RetroColumnSchema.parse(c)).toBe(c);
    }
  });

  it("rejects unknown columns", () => {
    expect(() => RetroColumnSchema.parse("shoutouts")).toThrow();
  });
});

describe("CreateRetroSchema", () => {
  it("requires sprint_id and team_id as UUIDs", () => {
    expect(() => CreateRetroSchema.parse({})).toThrow();
    expect(() =>
      CreateRetroSchema.parse({ sprint_id: "bad", team_id: uuid() }),
    ).toThrow();
    expect(() =>
      CreateRetroSchema.parse({ sprint_id: uuid(), team_id: "bad" }),
    ).toThrow();
  });

  it("accepts a valid payload", () => {
    const result = CreateRetroSchema.parse({
      sprint_id: uuid(),
      team_id: uuid(),
    });
    expect(result.sprint_id).toBe(uuid());
  });

  it("accepts an optional facilitator_id", () => {
    expect(() =>
      CreateRetroSchema.parse({
        sprint_id: uuid(),
        team_id: uuid(),
        facilitator_id: uuid(),
      }),
    ).not.toThrow();
  });

  it("rejects non-UUID facilitator_id", () => {
    expect(() =>
      CreateRetroSchema.parse({
        sprint_id: uuid(),
        team_id: uuid(),
        facilitator_id: "nope",
      }),
    ).toThrow();
  });
});

describe("UpdateRetroSchema", () => {
  it("accepts an empty object", () => {
    expect(() => UpdateRetroSchema.parse({})).not.toThrow();
  });

  it("accepts score fields within 1-5 range", () => {
    expect(() =>
      UpdateRetroSchema.parse({
        lead_accuracy_score: 3,
        team_health_score: 5,
      }),
    ).not.toThrow();
  });

  it("rejects score below 1", () => {
    expect(() => UpdateRetroSchema.parse({ lead_accuracy_score: 0 })).toThrow();
  });

  it("rejects score above 5", () => {
    expect(() => UpdateRetroSchema.parse({ team_health_score: 6 })).toThrow();
  });

  it("accepts participant UUIDs as an array", () => {
    expect(() =>
      UpdateRetroSchema.parse({ participants: [uuid()] }),
    ).not.toThrow();
  });

  it("rejects a non-UUID participant", () => {
    expect(() =>
      UpdateRetroSchema.parse({ participants: ["bogus"] }),
    ).toThrow();
  });
});

describe("AddRetroItemSchema", () => {
  it("requires column and item", () => {
    expect(() => AddRetroItemSchema.parse({})).toThrow();
  });

  it("rejects empty item", () => {
    expect(() =>
      AddRetroItemSchema.parse({ column: "action_items", item: "" }),
    ).toThrow();
  });

  it("rejects item longer than 500 chars", () => {
    expect(() =>
      AddRetroItemSchema.parse({
        column: "action_items",
        item: "a".repeat(501),
      }),
    ).toThrow();
  });

  it("accepts a valid payload", () => {
    expect(
      AddRetroItemSchema.parse({
        column: "what_went_well",
        item: "Ship Gallery view",
      }).item,
    ).toBe("Ship Gallery view");
  });
});

describe("UpdateRetroItemSchema", () => {
  it("requires column, index, and newText", () => {
    expect(() =>
      UpdateRetroItemSchema.parse({ column: "action_items", index: 0 }),
    ).toThrow();
  });

  it("rejects negative index", () => {
    expect(() =>
      UpdateRetroItemSchema.parse({
        column: "action_items",
        index: -1,
        newText: "hello",
      }),
    ).toThrow();
  });

  it("rejects empty newText", () => {
    expect(() =>
      UpdateRetroItemSchema.parse({
        column: "action_items",
        index: 0,
        newText: "",
      }),
    ).toThrow();
  });

  it("accepts a valid payload", () => {
    expect(() =>
      UpdateRetroItemSchema.parse({
        column: "action_items",
        index: 2,
        newText: "Updated text",
      }),
    ).not.toThrow();
  });
});

describe("RemoveRetroItemSchema", () => {
  it("requires column and index", () => {
    expect(() =>
      RemoveRetroItemSchema.parse({ column: "action_items" }),
    ).toThrow();
  });

  it("rejects negative index", () => {
    expect(() =>
      RemoveRetroItemSchema.parse({ column: "action_items", index: -1 }),
    ).toThrow();
  });
});

describe("UpdateRetroScoresSchema", () => {
  it("accepts an empty object", () => {
    expect(() => UpdateRetroScoresSchema.parse({})).not.toThrow();
  });

  it("rejects out-of-range scores", () => {
    expect(() =>
      UpdateRetroScoresSchema.parse({ lead_accuracy_score: 6 }),
    ).toThrow();
    expect(() =>
      UpdateRetroScoresSchema.parse({ team_health_score: 0 }),
    ).toThrow();
  });

  it("accepts null scores (for clearing)", () => {
    expect(() =>
      UpdateRetroScoresSchema.parse({
        lead_accuracy_score: null,
        team_health_score: null,
      }),
    ).not.toThrow();
  });
});
