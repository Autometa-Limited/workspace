"use server";

/**
 * Workspace notification surface — the box's own boundary over notifications.
 *
 * Workspace components call THESE wrappers, never the OKR notifications action
 * directly. That keeps the feature self-contained: when the workspace is
 * extracted to its own repo, only the internal imports below get repointed at
 * the new app's notification implementation — the call sites don't move.
 *
 * Both wrappers keep the exact same names + signatures as the underlying
 * actions, so adopting them is a pure import-path swap (no call-site changes).
 * See ./BOUNDARY.md (Phase 0, slice 2).
 */

import {
  createNotification as createNotificationImpl,
  sendWorkspaceAlert as sendWorkspaceAlertImpl,
} from "@/lib/actions/notifications";

export async function createNotification(
  ...args: Parameters<typeof createNotificationImpl>
): Promise<void> {
  await createNotificationImpl(...args);
}

export async function sendWorkspaceAlert(
  ...args: Parameters<typeof sendWorkspaceAlertImpl>
) {
  return sendWorkspaceAlertImpl(...args);
}
