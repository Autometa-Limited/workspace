import type { Database } from "./database";

/**
 * A workflow rule (the "handoff" layer): when a task enters `trigger_stage_id`,
 * spawn a linked task in `target_pipeline_id` at `target_stage_id` and notify.
 * Backed by the `workflow_rules` junction table (migration 00148).
 */
export type WorkflowRule = Database["public"]["Tables"]["workflow_rules"]["Row"];

export type CreateWorkflowRuleInput = {
  name: string;
  teamId: string;
  triggerStageId: string;
  targetPipelineId: string;
  targetStageId?: string | null;
  linkType?: WorkflowRule["link_type"];
  titleTemplate?: string;
  copyAssignee?: boolean;
  notify?: boolean;
};

/** Expand a rule's title_template against a source task title. */
export function renderWorkflowTitle(
  template: string,
  sourceTitle: string,
): string {
  const rendered = template.replaceAll("{title}", sourceTitle).trim();
  return rendered.length > 0 ? rendered.slice(0, 200) : sourceTitle.slice(0, 200);
}
