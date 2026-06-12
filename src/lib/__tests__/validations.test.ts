/**
 * Validation Schema Tests
 *
 * Tests for Zod validation schemas across all entity types.
 */

import { describe, it, expect } from "vitest";

// Task validations
import {
  TaskStatusSchema,
  TaskPrioritySchema,
  TaskLinkTypeSchema,
  CreateTaskSchema,
  UpdateTaskSchema,
  UpdateTaskStatusSchema,
  CreateTaskLinkSchema,
  CreateTaskReferenceSchema,
} from "../validations/tasks";

// Period validations
import {
  PeriodTypeSchema,
  PeriodStatusSchema,
  CreatePeriodSchema,
  UpdatePeriodSchema,
} from "../validations/periods";

// Sprint validations
import {
  CreateSprintSchema,
  UpdateSprintSchema,
  UpdateSprintStatusSchema,
} from "../validations/sprints";

// Blocker validations
import {
  BlockerStatusSchema,
  BlockerPrioritySchema,
  CreateBlockerSchema,
  UpdateBlockerSchema,
  UpdateBlockerStatusSchema,
} from "../validations/blockers";

// KPI validations
import {
  KpiFrequencySchema,
  KpiDirectionSchema,
  KpiSourceSchema,
  CreateKpiSchema,
  UpdateKpiSchema,
  RecordMeasurementSchema,
  UpdateMeasurementSchema,
} from "../validations/kpis";

// Standup validations
import {
  CreateStandupSchema,
  UpdateStandupSchema,
} from "../validations/standups";

describe("Task Validations", () => {
  describe("TaskStatusSchema", () => {
    it("should accept valid statuses", () => {
      const validStatuses = ["backlog", "todo", "in_progress", "blocked", "in_review", "done", "cancelled"];
      validStatuses.forEach((status) => {
        expect(TaskStatusSchema.safeParse(status).success).toBe(true);
      });
    });

    it("should reject invalid status", () => {
      expect(TaskStatusSchema.safeParse("invalid").success).toBe(false);
      expect(TaskStatusSchema.safeParse("pending").success).toBe(false);
    });
  });

  describe("TaskPrioritySchema", () => {
    it("should accept valid priorities", () => {
      const validPriorities = ["p0", "p1", "p2", "p3"];
      validPriorities.forEach((priority) => {
        expect(TaskPrioritySchema.safeParse(priority).success).toBe(true);
      });
    });

    it("should reject invalid priority", () => {
      expect(TaskPrioritySchema.safeParse("p4").success).toBe(false);
      expect(TaskPrioritySchema.safeParse("high").success).toBe(false);
    });
  });

  describe("TaskLinkTypeSchema", () => {
    it("should accept valid link types", () => {
      const validTypes = ["blocks", "is_blocked_by", "relates_to", "duplicates", "is_duplicated_by"];
      validTypes.forEach((type) => {
        expect(TaskLinkTypeSchema.safeParse(type).success).toBe(true);
      });
    });
  });

  describe("CreateTaskSchema", () => {
    it("should accept valid task input", () => {
      const result = CreateTaskSchema.safeParse({
        title: "Test Task",
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.status).toBe("backlog"); // default
        expect(result.data.priority).toBe("p2"); // default
      }
    });

    it("should reject empty title", () => {
      const result = CreateTaskSchema.safeParse({
        title: "",
      });
      expect(result.success).toBe(false);
    });

    it("should reject title that is too long", () => {
      const result = CreateTaskSchema.safeParse({
        title: "a".repeat(201),
      });
      expect(result.success).toBe(false);
    });

    it("should accept valid UUIDs for relations", () => {
      const result = CreateTaskSchema.safeParse({
        title: "Test Task",
        assignee_id: "550e8400-e29b-41d4-a716-446655440000",
        sprint_id: "550e8400-e29b-41d4-a716-446655440001",
      });
      expect(result.success).toBe(true);
    });

    it("should reject invalid UUIDs", () => {
      const result = CreateTaskSchema.safeParse({
        title: "Test Task",
        assignee_id: "not-a-uuid",
      });
      expect(result.success).toBe(false);
    });

    it("should accept null values for optional fields", () => {
      const result = CreateTaskSchema.safeParse({
        title: "Test Task",
        description: null,
        assignee_id: null,
        due_date: null,
      });
      expect(result.success).toBe(true);
    });

    it("should accept tags array", () => {
      const result = CreateTaskSchema.safeParse({
        title: "Test Task",
        tags: ["bug", "frontend"],
      });
      expect(result.success).toBe(true);
    });
  });

  describe("UpdateTaskSchema", () => {
    it("should accept partial updates", () => {
      const result = UpdateTaskSchema.safeParse({
        title: "Updated Title",
      });
      expect(result.success).toBe(true);
    });

    it("should accept empty object", () => {
      const result = UpdateTaskSchema.safeParse({});
      expect(result.success).toBe(true);
    });

    it("should accept actual_hours in update", () => {
      const result = UpdateTaskSchema.safeParse({
        actual_hours: 5,
      });
      expect(result.success).toBe(true);
    });
  });

  describe("UpdateTaskStatusSchema", () => {
    it("should accept valid status", () => {
      const result = UpdateTaskStatusSchema.safeParse({
        status: "in_progress",
      });
      expect(result.success).toBe(true);
    });

    it("should reject invalid status", () => {
      const result = UpdateTaskStatusSchema.safeParse({
        status: "invalid",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("CreateTaskLinkSchema", () => {
    it("should accept valid task link", () => {
      const result = CreateTaskLinkSchema.safeParse({
        source_task_id: "550e8400-e29b-41d4-a716-446655440000",
        target_task_id: "550e8400-e29b-41d4-a716-446655440001",
        link_type: "blocks",
      });
      expect(result.success).toBe(true);
    });

    it("should reject invalid UUIDs", () => {
      const result = CreateTaskLinkSchema.safeParse({
        source_task_id: "invalid",
        target_task_id: "550e8400-e29b-41d4-a716-446655440001",
        link_type: "blocks",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("CreateTaskReferenceSchema", () => {
    it("should accept valid reference", () => {
      const result = CreateTaskReferenceSchema.safeParse({
        task_id: "550e8400-e29b-41d4-a716-446655440000",
        type: "jira",
        url: "https://jira.example.com/browse/PROJ-123",
      });
      expect(result.success).toBe(true);
    });

    it("should reject invalid URL", () => {
      const result = CreateTaskReferenceSchema.safeParse({
        task_id: "550e8400-e29b-41d4-a716-446655440000",
        type: "jira",
        url: "not-a-url",
      });
      expect(result.success).toBe(false);
    });
  });
});

describe("Period Validations", () => {
  describe("PeriodTypeSchema", () => {
    it("should accept valid period types", () => {
      const validTypes = ["annual", "quarter", "month", "custom", "ongoing"];
      validTypes.forEach((type) => {
        expect(PeriodTypeSchema.safeParse(type).success).toBe(true);
      });
    });

    it("should reject invalid type", () => {
      expect(PeriodTypeSchema.safeParse("weekly").success).toBe(false);
    });
  });

  describe("PeriodStatusSchema", () => {
    it("should accept valid statuses", () => {
      const validStatuses = ["active", "completed", "archived"];
      validStatuses.forEach((status) => {
        expect(PeriodStatusSchema.safeParse(status).success).toBe(true);
      });
    });
  });

  describe("CreatePeriodSchema", () => {
    it("should accept valid period input", () => {
      const result = CreatePeriodSchema.safeParse({
        name: "Q1 2026",
        type: "quarter",
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.status).toBe("active"); // default
      }
    });

    it("should reject empty name", () => {
      const result = CreatePeriodSchema.safeParse({
        name: "",
        type: "quarter",
      });
      expect(result.success).toBe(false);
    });

    it("should reject name that is too long", () => {
      const result = CreatePeriodSchema.safeParse({
        name: "a".repeat(101),
        type: "quarter",
      });
      expect(result.success).toBe(false);
    });

    it("should accept dates", () => {
      const result = CreatePeriodSchema.safeParse({
        name: "Q1 2026",
        type: "quarter",
        start_date: "2026-01-01",
        end_date: "2026-03-31",
      });
      expect(result.success).toBe(true);
    });

    it("should accept null dates for ongoing periods", () => {
      const result = CreatePeriodSchema.safeParse({
        name: "Continuous Improvement",
        type: "ongoing",
        start_date: null,
        end_date: null,
      });
      expect(result.success).toBe(true);
    });
  });

  describe("UpdatePeriodSchema", () => {
    it("should accept partial updates", () => {
      const result = UpdatePeriodSchema.safeParse({
        status: "completed",
      });
      expect(result.success).toBe(true);
    });

    it("should accept empty object", () => {
      const result = UpdatePeriodSchema.safeParse({});
      expect(result.success).toBe(true);
    });
  });
});

describe("Sprint Validations", () => {
  describe("CreateSprintSchema", () => {
    it("should accept valid sprint input", () => {
      const result = CreateSprintSchema.safeParse({
        team_id: "550e8400-e29b-41d4-a716-446655440000",
        name: "Sprint 1",
        start_date: "2026-01-01",
        end_date: "2026-01-14",
      });
      expect(result.success).toBe(true);
    });

    it("should reject missing team_id", () => {
      const result = CreateSprintSchema.safeParse({
        name: "Sprint 1",
        start_date: "2026-01-01",
        end_date: "2026-01-14",
      });
      expect(result.success).toBe(false);
    });

    it("should reject empty name", () => {
      const result = CreateSprintSchema.safeParse({
        team_id: "550e8400-e29b-41d4-a716-446655440000",
        name: "",
        start_date: "2026-01-01",
        end_date: "2026-01-14",
      });
      expect(result.success).toBe(false);
    });

    it("should reject end date before start date", () => {
      const result = CreateSprintSchema.safeParse({
        team_id: "550e8400-e29b-41d4-a716-446655440000",
        name: "Sprint 1",
        start_date: "2026-01-14",
        end_date: "2026-01-01",
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        // The refine adds an issue to the issues array
        const endDateError = result.error.issues.find(
          (issue) => issue.path.includes("end_date")
        );
        expect(endDateError).toBeDefined();
      }
    });

    it("should accept optional sprint number", () => {
      const result = CreateSprintSchema.safeParse({
        team_id: "550e8400-e29b-41d4-a716-446655440000",
        name: "Sprint 1",
        number: 1,
        start_date: "2026-01-01",
        end_date: "2026-01-14",
      });
      expect(result.success).toBe(true);
    });
  });

  describe("UpdateSprintSchema", () => {
    it("should accept partial updates", () => {
      const result = UpdateSprintSchema.safeParse({
        name: "Updated Sprint",
      });
      expect(result.success).toBe(true);
    });

    it("should accept status update", () => {
      const result = UpdateSprintSchema.safeParse({
        status: "active",
      });
      expect(result.success).toBe(true);
    });

    it("should reject invalid status", () => {
      const result = UpdateSprintSchema.safeParse({
        status: "invalid",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("UpdateSprintStatusSchema", () => {
    it("should accept valid status", () => {
      const validStatuses = ["planning", "active", "completed", "cancelled"];
      validStatuses.forEach((status) => {
        const result = UpdateSprintStatusSchema.safeParse({ status });
        expect(result.success).toBe(true);
      });
    });
  });
});

describe("Blocker Validations", () => {
  describe("BlockerStatusSchema", () => {
    it("should accept valid statuses", () => {
      const validStatuses = ["open", "in_progress", "resolved", "cancelled"];
      validStatuses.forEach((status) => {
        expect(BlockerStatusSchema.safeParse(status).success).toBe(true);
      });
    });
  });

  describe("BlockerPrioritySchema", () => {
    it("should accept valid priorities", () => {
      const validPriorities = ["critical", "high", "medium", "low"];
      validPriorities.forEach((priority) => {
        expect(BlockerPrioritySchema.safeParse(priority).success).toBe(true);
      });
    });
  });

  describe("CreateBlockerSchema", () => {
    it("should accept valid blocker input", () => {
      const result = CreateBlockerSchema.safeParse({
        title: "API is down",
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.status).toBe("open"); // default
        expect(result.data.priority).toBe("medium"); // default
      }
    });

    it("should reject empty title", () => {
      const result = CreateBlockerSchema.safeParse({
        title: "",
      });
      expect(result.success).toBe(false);
    });

    it("should accept team references", () => {
      const result = CreateBlockerSchema.safeParse({
        title: "API is down",
        blocked_team_id: "550e8400-e29b-41d4-a716-446655440000",
        blocking_team_id: "550e8400-e29b-41d4-a716-446655440001",
      });
      expect(result.success).toBe(true);
    });

    it("should accept OKR references", () => {
      const result = CreateBlockerSchema.safeParse({
        title: "API is down",
        impacted_company_okr_id: "550e8400-e29b-41d4-a716-446655440000",
        impacted_team_kr_id: "550e8400-e29b-41d4-a716-446655440001",
      });
      expect(result.success).toBe(true);
    });
  });

  describe("UpdateBlockerSchema", () => {
    it("should accept partial updates", () => {
      const result = UpdateBlockerSchema.safeParse({
        priority: "critical",
      });
      expect(result.success).toBe(true);
    });

    it("should accept resolution notes", () => {
      const result = UpdateBlockerSchema.safeParse({
        resolution_notes: "Fixed by restarting server",
      });
      expect(result.success).toBe(true);
    });

    it("should reject resolution notes that are too long", () => {
      const result = UpdateBlockerSchema.safeParse({
        resolution_notes: "a".repeat(2001),
      });
      expect(result.success).toBe(false);
    });
  });

  describe("UpdateBlockerStatusSchema", () => {
    it("should accept valid status with resolution notes", () => {
      const result = UpdateBlockerStatusSchema.safeParse({
        status: "resolved",
        resolution_notes: "Fixed the issue",
      });
      expect(result.success).toBe(true);
    });
  });
});

describe("KPI Validations", () => {
  describe("KpiFrequencySchema", () => {
    it("should accept valid frequencies", () => {
      const validFrequencies = ["daily", "weekly", "monthly", "quarterly"];
      validFrequencies.forEach((frequency) => {
        expect(KpiFrequencySchema.safeParse(frequency).success).toBe(true);
      });
    });
  });

  describe("KpiDirectionSchema", () => {
    it("should accept valid directions", () => {
      const validDirections = ["higher_is_better", "lower_is_better", "target_is_best"];
      validDirections.forEach((direction) => {
        expect(KpiDirectionSchema.safeParse(direction).success).toBe(true);
      });
    });
  });

  describe("KpiSourceSchema", () => {
    it("should accept valid sources", () => {
      const validSources = ["manual", "calculated", "integration"];
      validSources.forEach((source) => {
        expect(KpiSourceSchema.safeParse(source).success).toBe(true);
      });
    });
  });

  describe("CreateKpiSchema", () => {
    it("should accept valid KPI input", () => {
      const result = CreateKpiSchema.safeParse({
        name: "Revenue",
        target_value: 1000000,
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.frequency).toBe("monthly"); // default
        expect(result.data.direction).toBe("higher_is_better"); // default
        expect(result.data.source).toBe("manual"); // default
        expect(result.data.is_active).toBe(true); // default
      }
    });

    it("should reject empty name", () => {
      const result = CreateKpiSchema.safeParse({
        name: "",
        target_value: 100,
      });
      expect(result.success).toBe(false);
    });

    it("should reject missing target_value", () => {
      const result = CreateKpiSchema.safeParse({
        name: "Revenue",
      });
      expect(result.success).toBe(false);
    });

    it("should accept unit", () => {
      const result = CreateKpiSchema.safeParse({
        name: "Revenue",
        target_value: 1000000,
        unit: "$",
      });
      expect(result.success).toBe(true);
    });

    it("should reject unit that is too long", () => {
      const result = CreateKpiSchema.safeParse({
        name: "Revenue",
        target_value: 1000000,
        unit: "a".repeat(21),
      });
      expect(result.success).toBe(false);
    });

    it("should accept integration config", () => {
      const result = CreateKpiSchema.safeParse({
        name: "Revenue",
        target_value: 1000000,
        source: "integration",
        integration_type: "stripe",
        integration_config: { api_key: "xxx" },
      });
      expect(result.success).toBe(true);
    });
  });

  describe("UpdateKpiSchema", () => {
    it("should accept partial updates", () => {
      const result = UpdateKpiSchema.safeParse({
        target_value: 2000000,
      });
      expect(result.success).toBe(true);
    });

    it("should accept is_active update", () => {
      const result = UpdateKpiSchema.safeParse({
        is_active: false,
      });
      expect(result.success).toBe(true);
    });
  });

  describe("RecordMeasurementSchema", () => {
    it("should accept valid measurement", () => {
      const result = RecordMeasurementSchema.safeParse({
        kpi_id: "550e8400-e29b-41d4-a716-446655440000",
        value: 500000,
        date: "2026-01-15",
      });
      expect(result.success).toBe(true);
    });

    it("should reject missing kpi_id", () => {
      const result = RecordMeasurementSchema.safeParse({
        value: 500000,
        date: "2026-01-15",
      });
      expect(result.success).toBe(false);
    });

    it("should reject missing value", () => {
      const result = RecordMeasurementSchema.safeParse({
        kpi_id: "550e8400-e29b-41d4-a716-446655440000",
        date: "2026-01-15",
      });
      expect(result.success).toBe(false);
    });

    it("should reject missing date", () => {
      const result = RecordMeasurementSchema.safeParse({
        kpi_id: "550e8400-e29b-41d4-a716-446655440000",
        value: 500000,
      });
      expect(result.success).toBe(false);
    });

    it("should accept notes", () => {
      const result = RecordMeasurementSchema.safeParse({
        kpi_id: "550e8400-e29b-41d4-a716-446655440000",
        value: 500000,
        date: "2026-01-15",
        notes: "End of month measurement",
      });
      expect(result.success).toBe(true);
    });
  });

  describe("UpdateMeasurementSchema", () => {
    it("should accept partial updates", () => {
      const result = UpdateMeasurementSchema.safeParse({
        value: 600000,
      });
      expect(result.success).toBe(true);
    });

    it("should accept notes update", () => {
      const result = UpdateMeasurementSchema.safeParse({
        notes: "Corrected value",
      });
      expect(result.success).toBe(true);
    });
  });
});

describe("Standup Validations", () => {
  describe("CreateStandupSchema", () => {
    it("should accept valid standup input", () => {
      const result = CreateStandupSchema.safeParse({
        yesterday: "Worked on feature X",
        today: "Will work on feature Y",
        mood: 4,
      });
      expect(result.success).toBe(true);
    });

    it("should accept empty standup", () => {
      const result = CreateStandupSchema.safeParse({});
      expect(result.success).toBe(true);
    });

    it("should accept date override", () => {
      const result = CreateStandupSchema.safeParse({
        date: "2026-01-14",
        yesterday: "Worked on feature X",
      });
      expect(result.success).toBe(true);
    });

    it("should reject mood below 1", () => {
      const result = CreateStandupSchema.safeParse({
        mood: 0,
      });
      expect(result.success).toBe(false);
    });

    it("should reject mood above 5", () => {
      const result = CreateStandupSchema.safeParse({
        mood: 6,
      });
      expect(result.success).toBe(false);
    });

    it("should accept mood between 1 and 5", () => {
      for (let mood = 1; mood <= 5; mood++) {
        const result = CreateStandupSchema.safeParse({ mood });
        expect(result.success).toBe(true);
      }
    });

    it("should reject text that is too long", () => {
      const result = CreateStandupSchema.safeParse({
        yesterday: "a".repeat(2001),
      });
      expect(result.success).toBe(false);
    });
  });

  describe("UpdateStandupSchema", () => {
    it("should accept partial updates", () => {
      const result = UpdateStandupSchema.safeParse({
        today: "Updated plan",
      });
      expect(result.success).toBe(true);
    });

    it("should accept mood update", () => {
      const result = UpdateStandupSchema.safeParse({
        mood: 5,
      });
      expect(result.success).toBe(true);
    });

    it("should accept null values", () => {
      const result = UpdateStandupSchema.safeParse({
        notes: null,
      });
      expect(result.success).toBe(true);
    });
  });
});
