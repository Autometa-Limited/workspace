// Task-related type definitions

export type TaskStatus =
  | "backlog"
  | "todo"
  | "in_progress"
  | "blocked"
  | "in_review"
  | "done"
  | "cancelled";

export type TaskPriority = "p0" | "p1" | "p2" | "p3";

export type TaskLinkType =
  | "blocks"
  | "is_blocked_by"
  | "relates_to"
  | "duplicates"
  | "is_duplicated_by"
  | "causes"
  | "is_caused_by"
  | "parent_of"
  | "child_of";

export interface TaskLink {
  id: string;
  source_task_id: string;
  target_task_id: string;
  link_type: TaskLinkType;
  created_by: string | null;
  created_at: string;
  linked_task?: {
    id: string;
    title: string;
    status: TaskStatus;
  };
}

export interface TaskReference {
  id: string;
  task_id: string;
  type: string;
  url: string;
  title: string | null;
  created_at: string;
}

export interface ActivityLogEntry {
  id: string;
  org_id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  actor?: {
    id: string;
    name: string;
  } | null;
}

export interface TaskAttachment {
  url: string;
  name: string;
  mime: string;
  size: number;
}

export type GroomingVerdict = "ready" | "needs_grooming" | "blocked";

/**
 * Latest AI grooming verdict for a delivery artifact (snapshot, not a thread).
 * Written by the in-app agent after running the planning-1 readiness checklist
 * against the task's Document + custom fields + status.
 */
export interface TaskGrooming {
  verdict: GroomingVerdict;
  decision: string; // execution decision (planning-1 four options)
  summary: string; // short markdown report
  checked_at: string; // ISO timestamp
  checked_by: string | null; // person id
}

export const GROOMING_VERDICT_CONFIG: Record<
  GroomingVerdict,
  { label: string; color: string }
> = {
  ready: { label: "Ready for execution", color: "bg-success/15 text-success" },
  needs_grooming: {
    label: "Needs grooming",
    color: "bg-warning/15 text-warning",
  },
  blocked: { label: "Blocked", color: "bg-destructive/15 text-destructive" },
};

export interface Task {
  id: string;
  org_id: string;
  team_id: string;
  sprint_id: string | null;
  assignee_id: string | null;
  created_by: string | null;
  title: string;
  description: string | null;
  document_md: string | null;
  attachments: TaskAttachment[];
  grooming: TaskGrooming | null;
  status: TaskStatus;
  priority: TaskPriority;
  company_kr_id: string | null;
  team_kr_id: string | null;
  estimated_hours: number | null;
  actual_hours: number | null;
  story_points: number | null;
  due_date: string | null;
  start_date: string | null;
  completed_at: string | null;
  parent_task_id: string | null;
  pipeline_stage_id: string | null;
  pipeline_id: string | null;
  tags: string[] | null;
  created_at: string;
  updated_at: string;
}

export interface KeyResultInfo {
  id: string;
  title: string;
  okr_id: string;
  team_id?: string;
  team?: {
    id: string;
    name: string;
  } | null;
  okr?: {
    id: string;
    objective: string;
  } | null;
  period?: {
    id: string;
    name: string;
  } | null;
}

export interface TaskWithRelations extends Task {
  assignee?: {
    id: string;
    name: string;
  } | null;
  team?: {
    id: string;
    name: string;
  } | null;
  sprint?: {
    id: string;
    name: string;
  } | null;
  // Custom pipeline stage the task currently sits on (when its team uses a
  // pipeline). Display this instead of the raw status on cards/lists.
  pipeline_stage?: {
    id: string;
    name: string;
    color: string;
    maps_to_status: string | null;
  } | null;
  team_kr?: KeyResultInfo | null;
  company_kr?: KeyResultInfo | null;
  okr_hidden?: boolean;
  created_by_person?: {
    id: string;
    name: string;
  } | null;
  subtasks?: TaskWithRelations[];
  task_links?: TaskLink[];
  task_references?: TaskReference[];
  activity_log?: ActivityLogEntry[];
}

export interface Team {
  id: string;
  name: string;
}

export interface Person {
  id: string;
  name: string;
  team_ids?: string[];
}

export interface Sprint {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  status?: string;
  team_id?: string;
  team_name?: string;
}

export const TASK_STATUS_CONFIG: Record<
  TaskStatus,
  { label: string; color: string; borderColor: string }
> = {
  backlog: {
    label: "Backlog",
    color: "!bg-muted !text-muted-foreground",
    borderColor: "border-border",
  },
  todo: {
    label: "To Do",
    color: "!bg-secondary !text-secondary-foreground",
    borderColor: "border-border",
  },
  in_progress: {
    label: "In Progress",
    color: "!bg-info/15 !text-info",
    borderColor: "border-info/50",
  },
  blocked: {
    label: "Blocked",
    color: "!bg-destructive/15 !text-destructive",
    borderColor: "border-destructive/50",
  },
  in_review: {
    // Purple is the one deliberately distinct status hue (no semantic token).
    label: "In Review",
    color:
      "!bg-purple-100 !text-purple-700 dark:!bg-purple-900 dark:!text-purple-300",
    borderColor: "border-purple-400 dark:border-purple-500",
  },
  done: {
    label: "Done",
    color: "!bg-success/15 !text-success",
    borderColor: "border-success/50",
  },
  cancelled: {
    label: "Cancelled",
    color: "!bg-muted !text-muted-foreground/60",
    borderColor: "border-border",
  },
};

export const TASK_PRIORITY_CONFIG: Record<
  TaskPriority,
  { label: string; color: string }
> = {
  p0: {
    label: "P0",
    color:
      "bg-red-100 text-red-700 border-red-200 dark:bg-red-900 dark:text-red-300",
  },
  p1: {
    label: "P1",
    color:
      "bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-900 dark:text-orange-300",
  },
  p2: {
    label: "P2",
    color:
      "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-900 dark:text-amber-300",
  },
  p3: {
    label: "P3",
    color:
      "bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-800 dark:text-gray-400",
  },
};

// Kanban columns for board view
export const KANBAN_COLUMNS: TaskStatus[] = [
  "backlog",
  "todo",
  "in_progress",
  "blocked",
  "in_review",
  "done",
];

// Task link type configuration for UI
export const TASK_LINK_TYPE_CONFIG: Record<
  TaskLinkType,
  { label: string; inverseLabel: string; color: string }
> = {
  blocks: {
    label: "Blocks",
    inverseLabel: "is blocked by",
    color: "text-red-600",
  },
  is_blocked_by: {
    label: "Is blocked by",
    inverseLabel: "blocks",
    color: "text-red-600",
  },
  relates_to: {
    label: "Relates to",
    inverseLabel: "relates to",
    color: "text-blue-600",
  },
  duplicates: {
    label: "Duplicates",
    inverseLabel: "is duplicated by",
    color: "text-orange-600",
  },
  is_duplicated_by: {
    label: "Is duplicated by",
    inverseLabel: "duplicates",
    color: "text-orange-600",
  },
  causes: {
    label: "Causes",
    inverseLabel: "is caused by",
    color: "text-purple-600",
  },
  is_caused_by: {
    label: "Is caused by",
    inverseLabel: "causes",
    color: "text-purple-600",
  },
  parent_of: {
    label: "Parent of",
    inverseLabel: "child of",
    color: "text-green-600",
  },
  child_of: {
    label: "Child of",
    inverseLabel: "parent of",
    color: "text-green-600",
  },
};

// Reference type configuration for UI (common external tools)
export const REFERENCE_TYPE_CONFIG: Record<
  string,
  { label: string; icon: string }
> = {
  notion: { label: "Notion", icon: "notion" },
  jira: { label: "Jira", icon: "jira" },
  figma: { label: "Figma", icon: "figma" },
  github: { label: "GitHub", icon: "github" },
  gitlab: { label: "GitLab", icon: "gitlab" },
  confluence: { label: "Confluence", icon: "confluence" },
  slack: { label: "Slack", icon: "slack" },
  google_doc: { label: "Google Doc", icon: "google_doc" },
  google_sheet: { label: "Google Sheet", icon: "google_sheet" },
  linear: { label: "Linear", icon: "linear" },
  workspace: { label: "Doc", icon: "workspace" },
  other: { label: "Link", icon: "link" },
};

/**
 * Scope a list of key results to a set of teams, for the bulk "assign Key
 * Result" picker on the Tasks page. The full KR list spans every team (loaded
 * that way so filter dropdowns stay complete), but when assigning a KR to
 * selected tasks we only want KRs relevant to those tasks' teams — assigning a
 * Finance KR to a Systems task is nonsensical. Company KRs (no team) are always
 * assignable; team KRs only when their team is in `selectedTeamIds`.
 */
export function scopeKeyResultsToTeams<
  T extends { type: "company" | "team"; team_id?: string },
>(keyResults: T[], selectedTeamIds: Set<string>): T[] {
  return keyResults.filter((kr) =>
    kr.type === "company"
      ? true
      : kr.team_id
        ? selectedTeamIds.has(kr.team_id)
        : true,
  );
}
