import { describe, it, expect } from "vitest";
import {
  isNotificationEnabled,
  NOTIFICATION_TYPE_CONFIG,
  type NotificationPreferences,
  type NotificationType,
} from "../notifications";

describe("isNotificationEnabled", () => {
  it("returns true when prefs is null (all enabled by default)", () => {
    expect(isNotificationEnabled(null, "task_assigned")).toBe(true);
  });

  it("returns true when prefs is undefined (all enabled by default)", () => {
    expect(isNotificationEnabled(undefined, "task_assigned")).toBe(true);
  });

  it("returns true for an empty preferences map (every key is missing)", () => {
    expect(isNotificationEnabled({}, "mention")).toBe(true);
  });

  it("returns true when the key is explicitly true", () => {
    const prefs: NotificationPreferences = { task_assigned: true };
    expect(isNotificationEnabled(prefs, "task_assigned")).toBe(true);
  });

  it("returns false only when the key is explicitly false", () => {
    const prefs: NotificationPreferences = { task_assigned: false };
    expect(isNotificationEnabled(prefs, "task_assigned")).toBe(false);
  });

  it("ignores prefs for other notification types", () => {
    const prefs: NotificationPreferences = { task_assigned: false };
    // mention isn't set → should default to enabled even when another
    // key is explicitly false.
    expect(isNotificationEnabled(prefs, "mention")).toBe(true);
  });
});

describe("NOTIFICATION_TYPE_CONFIG", () => {
  it("has an entry for every NotificationType", () => {
    const types: NotificationType[] = [
      "task_assigned",
      "task_due_soon",
      "blocker_created",
      "blocker_assigned",
      "blocker_resolved",
      "blocker_overdue",
      "blocker_focus",
      "sprint_starting",
      "sprint_completed",
      "standup_reminder",
      "standup_summary",
      "mention",
      "workspace_comment",
      "workspace_assigned",
      "workspace_deadline",
    ];
    for (const t of types) {
      expect(NOTIFICATION_TYPE_CONFIG[t]).toBeDefined();
      expect(NOTIFICATION_TYPE_CONFIG[t].label.length).toBeGreaterThan(0);
      expect(NOTIFICATION_TYPE_CONFIG[t].description.length).toBeGreaterThan(0);
    }
  });
});
