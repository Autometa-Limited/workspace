import { describe, it, expect } from "vitest";
import {
  OkrStatusSchema,
  CreateCompanyOkrSchema,
  UpdateCompanyOkrSchema,
  CreateTeamOkrSchema,
  UpdateTeamOkrSchema,
  AddKeyResultSchema,
  UpdateKeyResultSchema,
  CloseOKRSchema,
} from "../okrs";

const uuid = () => "11111111-1111-4111-8111-111111111111";
const uuid2 = () => "22222222-2222-4222-8222-222222222222";

describe("OkrStatusSchema", () => {
  it("accepts every declared status", () => {
    for (const s of [
      "draft",
      "active",
      "completed",
      "cancelled",
      "closed",
      "frozen",
    ]) {
      expect(OkrStatusSchema.parse(s)).toBe(s);
    }
  });

  it("rejects unknown statuses", () => {
    expect(() => OkrStatusSchema.parse("archived")).toThrow();
    expect(() => OkrStatusSchema.parse("")).toThrow();
  });
});

describe("CreateCompanyOkrSchema", () => {
  it("accepts a minimal valid payload and defaults status to draft", () => {
    const result = CreateCompanyOkrSchema.parse({ objective: "Grow revenue" });
    expect(result.status).toBe("draft");
    expect(result.objective).toBe("Grow revenue");
  });

  it("accepts full payload with nullable fields set to null", () => {
    const result = CreateCompanyOkrSchema.parse({
      objective: "Grow",
      description: null,
      owner_id: null,
      period_id: null,
    });
    expect(result.owner_id).toBeNull();
    expect(result.period_id).toBeNull();
  });

  it("rejects empty objective", () => {
    expect(() => CreateCompanyOkrSchema.parse({ objective: "" })).toThrow();
  });

  it("rejects objective longer than 300 chars", () => {
    expect(() =>
      CreateCompanyOkrSchema.parse({ objective: "a".repeat(301) }),
    ).toThrow();
  });

  it("rejects description longer than 1000 chars", () => {
    expect(() =>
      CreateCompanyOkrSchema.parse({
        objective: "Grow",
        description: "a".repeat(1001),
      }),
    ).toThrow();
  });

  it("rejects non-UUID owner_id", () => {
    expect(() =>
      CreateCompanyOkrSchema.parse({
        objective: "Grow",
        owner_id: "not-a-uuid",
      }),
    ).toThrow();
  });

  it("rejects non-UUID period_id", () => {
    expect(() =>
      CreateCompanyOkrSchema.parse({
        objective: "Grow",
        period_id: "not-a-uuid",
      }),
    ).toThrow();
  });
});

describe("UpdateCompanyOkrSchema", () => {
  it("accepts an empty object (all fields optional)", () => {
    expect(() => UpdateCompanyOkrSchema.parse({})).not.toThrow();
  });

  it("accepts progress_percent between 0 and 100", () => {
    expect(
      UpdateCompanyOkrSchema.parse({ progress_percent: 50 }).progress_percent,
    ).toBe(50);
  });

  it("rejects progress_percent below 0", () => {
    expect(() =>
      UpdateCompanyOkrSchema.parse({ progress_percent: -1 }),
    ).toThrow();
  });

  it("rejects progress_percent above 100", () => {
    expect(() =>
      UpdateCompanyOkrSchema.parse({ progress_percent: 101 }),
    ).toThrow();
  });
});

describe("CreateTeamOkrSchema", () => {
  it("requires team_id as a UUID", () => {
    expect(() => CreateTeamOkrSchema.parse({ objective: "Ship" })).toThrow();
    expect(() =>
      CreateTeamOkrSchema.parse({ objective: "Ship", team_id: "bad" }),
    ).toThrow();
  });

  it("accepts a valid payload with default status", () => {
    const parsed = CreateTeamOkrSchema.parse({
      objective: "Ship feature X",
      team_id: uuid(),
    });
    expect(parsed.status).toBe("draft");
  });

  it("accepts parent_okr_id when provided", () => {
    const parsed = CreateTeamOkrSchema.parse({
      objective: "Ship X",
      team_id: uuid(),
      parent_okr_id: uuid2(),
    });
    expect(parsed.parent_okr_id).toBe(uuid2());
  });

  it("rejects parent_okr_id when not a UUID", () => {
    expect(() =>
      CreateTeamOkrSchema.parse({
        objective: "Ship X",
        team_id: uuid(),
        parent_okr_id: "not-uuid",
      }),
    ).toThrow();
  });
});

describe("UpdateTeamOkrSchema", () => {
  it("accepts an empty object", () => {
    expect(() => UpdateTeamOkrSchema.parse({})).not.toThrow();
  });

  it("rejects an empty objective string (min length 1)", () => {
    expect(() => UpdateTeamOkrSchema.parse({ objective: "" })).toThrow();
  });

  it("accepts team_id as UUID", () => {
    expect(() => UpdateTeamOkrSchema.parse({ team_id: uuid() })).not.toThrow();
  });
});

describe("AddKeyResultSchema", () => {
  it("requires target_value", () => {
    expect(() => AddKeyResultSchema.parse({ title: "KR" })).toThrow();
  });

  it("defaults start_value and current_value to 0", () => {
    const parsed = AddKeyResultSchema.parse({
      title: "KR",
      target_value: 100,
    });
    expect(parsed.start_value).toBe(0);
    expect(parsed.current_value).toBe(0);
  });

  it("rejects empty title", () => {
    expect(() =>
      AddKeyResultSchema.parse({ title: "", target_value: 100 }),
    ).toThrow();
  });

  it("rejects unit longer than 20 chars", () => {
    expect(() =>
      AddKeyResultSchema.parse({
        title: "KR",
        target_value: 100,
        unit: "a".repeat(21),
      }),
    ).toThrow();
  });

  it("rejects notes longer than 2000 chars", () => {
    expect(() =>
      AddKeyResultSchema.parse({
        title: "KR",
        target_value: 100,
        notes: "a".repeat(2001),
      }),
    ).toThrow();
  });
});

describe("UpdateKeyResultSchema", () => {
  it("accepts an empty object", () => {
    expect(() => UpdateKeyResultSchema.parse({})).not.toThrow();
  });

  it("accepts every declared KR status", () => {
    for (const s of ["not_started", "in_progress", "at_risk", "completed"]) {
      expect(UpdateKeyResultSchema.parse({ status: s as never }).status).toBe(
        s,
      );
    }
  });

  it("rejects an unknown KR status", () => {
    expect(() =>
      UpdateKeyResultSchema.parse({ status: "bogus" as never }),
    ).toThrow();
  });
});

describe("CloseOKRSchema", () => {
  it("accepts an empty object", () => {
    expect(() => CloseOKRSchema.parse({})).not.toThrow();
  });

  it("rejects closing_remarks longer than 2000 chars", () => {
    expect(() =>
      CloseOKRSchema.parse({ closing_remarks: "a".repeat(2001) }),
    ).toThrow();
  });

  it("accepts closing_remarks up to 2000 chars", () => {
    expect(() =>
      CloseOKRSchema.parse({ closing_remarks: "a".repeat(2000) }),
    ).not.toThrow();
  });
});
