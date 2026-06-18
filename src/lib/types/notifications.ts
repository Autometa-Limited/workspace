export type NotificationType =
  | "task_assigned"
  | "task_due_soon"
  | "blocker_created"
  | "blocker_assigned"
  | "blocker_resolved"
  | "blocker_overdue"
  | "blocker_focus"
  | "sprint_starting"
  | "sprint_completed"
  | "standup_reminder"
  | "standup_summary"
  | "mention"
  | "workspace_comment"
  | "workspace_assigned"
  | "workspace_deadline"
  | "workspace_invite";

export interface Notification {
  id: string;
  org_id: string;
  person_id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  link: string | null;
  is_read: boolean;
  created_at: string;
  updated_at: string;
}

/** Map of notification type → enabled/disabled. Missing key = enabled. */
export type NotificationPreferences = Partial<
  Record<NotificationType, boolean>
>;

export const NOTIFICATION_TYPE_CONFIG: Record<
  NotificationType,
  { label: string; description: string }
> = {
  task_assigned: {
    label: "Task Assigned",
    description: "When a task is assigned or reassigned to you",
  },
  task_due_soon: {
    label: "Overdue Tasks",
    description: "Daily reminder for your overdue tasks",
  },
  blocker_created: {
    label: "Blocker Created",
    description: "When a blocker is created and assigned to you",
  },
  blocker_assigned: {
    label: "Blocker Assigned",
    description: "When an existing blocker is assigned to you",
  },
  blocker_resolved: {
    label: "Blocker Resolved",
    description: "When a blocker you reported is resolved",
  },
  blocker_overdue: {
    label: "Blocker Overdue",
    description: "When a blocker you own is past its deadline",
  },
  blocker_focus: {
    label: "Blocker Focus",
    description: "Daily reminder to work on your unresolved blockers",
  },
  sprint_starting: {
    label: "Sprint Started",
    description: "When a sprint starts for your team",
  },
  sprint_completed: {
    label: "Sprint Completed",
    description: "When a sprint is completed for your team",
  },
  standup_reminder: {
    label: "Standup Reminder",
    description: "Daily reminder if you haven't submitted your standup",
  },
  standup_summary: {
    label: "Standup Summary",
    description: "Daily team standup summary",
  },
  mention: {
    label: "Mentions",
    description: "When someone mentions or assigns you in workspace",
  },
  workspace_comment: {
    label: "Workspace Comments",
    description: "When someone comments on a page or row you created",
  },
  workspace_assigned: {
    label: "Workspace Assigned",
    description: "When you are assigned to a workspace row or ticket",
  },
  workspace_deadline: {
    label: "Workspace Deadline",
    description:
      "Reminder the day before and day-of when a workspace deadline is approaching",
  },
  workspace_invite: {
    label: "Workspace Invites",
    description:
      "When you're invited or added to a workspace or teamspace",
  },
};

/** Check if a notification type is enabled for given preferences */
export function isNotificationEnabled(
  prefs: NotificationPreferences | null | undefined,
  type: NotificationType,
): boolean {
  if (!prefs) return true; // null/undefined = all enabled
  return prefs[type] !== false; // missing key = enabled
}
