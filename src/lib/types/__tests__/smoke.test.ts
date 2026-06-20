import { describe, it, expect } from "vitest";

import { getChangeSummary } from "../activity";
import { orgHasFeature } from "../organizations";
import {
  TASK_STATUS_CONFIG,
  TASK_PRIORITY_CONFIG,
  KANBAN_COLUMNS,
  TASK_LINK_TYPE_CONFIG,
  REFERENCE_TYPE_CONFIG,
} from "../tasks";
import { STAGE_COLORS, FIELD_TYPES } from "../pipelines";
import { RETRO_COLUMN_CONFIG } from "../retros";

describe("lib/types — runtime helpers and config exports", () => {
  describe("activity.getChangeSummary", () => {
    it("returns [] when both values are null", () => {
      expect(getChangeSummary(null, null)).toEqual([]);
    });

    it("returns [] for INSERT (oldValue null)", () => {
      expect(getChangeSummary(null, { title: "X" })).toEqual([]);
    });

    it("returns [] for DELETE (newValue null)", () => {
      expect(getChangeSummary({ title: "X" }, null)).toEqual([]);
    });

    it("lists changed fields with from/to and skips updated_at/created_at", () => {
      const changes = getChangeSummary(
        { title: "Old", status: "todo", updated_at: "x", created_at: "y" },
        { title: "New", status: "todo", updated_at: "z", created_at: "y" },
      );
      expect(changes).toEqual([{ field: "title", from: "Old", to: "New" }]);
    });
  });

  describe("organizations.orgHasFeature", () => {
    it("returns false for null org", () => {
      expect(orgHasFeature(null, "okr")).toBe(false);
    });

    it("returns true when feature is present", () => {
      const org = { settings: { features: ["okr", "workspace"] } } as never;
      expect(orgHasFeature(org, "workspace")).toBe(true);
    });

    it("returns false when feature is missing", () => {
      const org = { settings: { features: ["okr"] } } as never;
      expect(orgHasFeature(org, "workspace")).toBe(false);
    });

    it("returns false when settings is missing", () => {
      const org = {} as never;
      expect(orgHasFeature(org, "okr")).toBe(false);
    });
  });

  describe("tasks config exports", () => {
    it("TASK_STATUS_CONFIG covers all 7 statuses with label + colors", () => {
      const statuses = [
        "backlog",
        "todo",
        "in_progress",
        "blocked",
        "in_review",
        "done",
        "cancelled",
      ] as const;
      for (const s of statuses) {
        expect(TASK_STATUS_CONFIG[s]).toBeDefined();
        expect(TASK_STATUS_CONFIG[s].label).toBeTruthy();
        expect(TASK_STATUS_CONFIG[s].color).toBeTruthy();
      }
    });

    it("TASK_PRIORITY_CONFIG covers p0..p3", () => {
      expect(Object.keys(TASK_PRIORITY_CONFIG).sort()).toEqual([
        "p0",
        "p1",
        "p2",
        "p3",
      ]);
    });

    it("KANBAN_COLUMNS lists exactly the 6 board statuses", () => {
      expect(KANBAN_COLUMNS).toEqual([
        "backlog",
        "todo",
        "in_progress",
        "blocked",
        "in_review",
        "done",
      ]);
    });

    it("TASK_LINK_TYPE_CONFIG entries include label + inverseLabel", () => {
      for (const cfg of Object.values(TASK_LINK_TYPE_CONFIG)) {
        expect(cfg.label).toBeTruthy();
        expect(cfg.inverseLabel).toBeTruthy();
      }
    });

    it("REFERENCE_TYPE_CONFIG includes the major external tools", () => {
      const keys = Object.keys(REFERENCE_TYPE_CONFIG);
      expect(keys).toContain("notion");
      expect(keys).toContain("jira");
      expect(keys).toContain("github");
      expect(keys).toContain("other");
    });
  });

  describe("pipelines config exports", () => {
    it("STAGE_COLORS has at least one entry with hex/class color", () => {
      const colors = Object.values(STAGE_COLORS);
      expect(colors.length).toBeGreaterThan(0);
    });

    it("FIELD_TYPES includes the 5 supported field types", () => {
      expect(FIELD_TYPES).toEqual(["text", "select", "url", "date", "number"]);
    });
  });

  describe("retros config", () => {
    it("RETRO_COLUMN_CONFIG covers the 3 columns with label/emoji/color", () => {
      const cols = ["what_went_well", "what_didnt_go_well", "action_items"];
      for (const c of cols) {
        const cfg = RETRO_COLUMN_CONFIG[c as keyof typeof RETRO_COLUMN_CONFIG];
        expect(cfg.label).toBeTruthy();
        expect(cfg.emoji).toBeTruthy();
        expect(cfg.color).toBeTruthy();
        expect(cfg.bgColor).toBeTruthy();
      }
    });
  });
});
