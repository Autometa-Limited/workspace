"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { getServerContext, isOwner } from "@/lib/workspace/server-context";
import { getCurrentUser } from "@/lib/data/common";
import { type ActionResult, success, error } from "@/lib/types/actions";
import {
  type Notification,
  type NotificationType,
  type NotificationPreferences,
  isNotificationEnabled,
} from "@/lib/types/notifications";
import {
  sendToGoogleChat,
  notifyPerson,
  notifyWorkspaceChannel,
  getMentionTags,
  sendDmViaChatApiByPersonId,
  syncGoogleChatIds as syncGoogleChatIdsCore,
} from "@/lib/notifications";
import {
  sendWorkspaceNotificationEmail,
  type WorkspaceEmailEvent,
} from "@/lib/email";

/**
 * Get the org's channel webhook URL (org_owner only)
 */
export async function getChannelWebhookUrl(): Promise<string | null> {
  const ctx = await getServerContext();
  if (!ctx || !isOwner(ctx)) return null;

  const supabase = await createAdminClient();
  const { data } = await supabase
    .from("organizations")
    .select("settings")
    .eq("id", ctx.orgId)
    .single();

  return (
    (data?.settings as Record<string, string> | null)
      ?.chat_channel_webhook_url ?? null
  );
}

/**
 * Get the org's workspace webhook URL (org_owner only)
 */
export async function getWorkspaceWebhookUrl(): Promise<string | null> {
  const ctx = await getServerContext();
  if (!ctx || !isOwner(ctx)) return null;

  const supabase = await createAdminClient();
  const { data } = await supabase
    .from("organizations")
    .select("settings")
    .eq("id", ctx.orgId)
    .single();

  return (
    (data?.settings as Record<string, string> | null)
      ?.workspace_channel_webhook_url ?? null
  );
}

/**
 * Save the org's workspace webhook URL (org_owner only)
 */
export async function saveWorkspaceWebhookUrl(
  url: string,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) return error("Not authenticated");
  if (!isOwner(ctx))
    return error("Only org owners can set the workspace webhook");

  const supabase = await createAdminClient();

  const { data: org } = await supabase
    .from("organizations")
    .select("settings")
    .eq("id", ctx.orgId)
    .single();

  const currentSettings = (org?.settings as Record<string, unknown>) || {};

  const { error: updateError } = await supabase
    .from("organizations")
    .update({
      settings: {
        ...currentSettings,
        workspace_channel_webhook_url: url || null,
      },
    })
    .eq("id", ctx.orgId);

  if (updateError) {
    return error("Failed to save workspace webhook URL");
  }

  return success(undefined);
}

/**
 * Save the org's channel webhook URL (org_owner only)
 */
export async function saveChannelWebhookUrl(
  url: string,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) return error("Not authenticated");
  if (!isOwner(ctx))
    return error("Only org owners can set the channel webhook");

  const supabase = await createAdminClient();

  // Get current settings to merge
  const { data: org } = await supabase
    .from("organizations")
    .select("settings")
    .eq("id", ctx.orgId)
    .single();

  const currentSettings = (org?.settings as Record<string, unknown>) || {};

  const { error: updateError } = await supabase
    .from("organizations")
    .update({
      settings: { ...currentSettings, chat_channel_webhook_url: url || null },
    })
    .eq("id", ctx.orgId);

  if (updateError) {
    return error("Failed to save channel webhook URL");
  }

  return success(undefined);
}

/**
 * Get the current user's personal webhook URL
 */
export async function getPersonalWebhookUrl(): Promise<string | null> {
  const ctx = await getServerContext();
  if (!ctx) return null;

  const supabase = await createAdminClient();
  const { data } = await supabase
    .from("people")
    .select("chat_webhook_url")
    .eq("id", ctx.personId)
    .single();

  return (data?.chat_webhook_url as string) ?? null;
}

/**
 * Save the current user's personal webhook URL
 */
export async function savePersonalWebhookUrl(
  url: string,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) return error("Not authenticated");

  const supabase = await createAdminClient();

  const { error: updateError } = await supabase
    .from("people")
    .update({ chat_webhook_url: url || null })
    .eq("id", ctx.personId);

  if (updateError) {
    return error("Failed to save personal webhook URL");
  }

  return success(undefined);
}

/**
 * Get a person's webhook URL (org_owner only)
 */
export async function getPersonWebhookUrl(
  personId: string,
): Promise<string | null> {
  const ctx = await getServerContext();
  if (!ctx || !isOwner(ctx)) return null;

  const supabase = await createAdminClient();
  const { data } = await supabase
    .from("people")
    .select("chat_webhook_url")
    .eq("id", personId)
    .single();

  return (data?.chat_webhook_url as string) ?? null;
}

/**
 * Save a person's webhook URL (org_owner only)
 */
export async function savePersonWebhookUrl(
  personId: string,
  url: string,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) return error("Not authenticated");
  if (!isOwner(ctx))
    return error("Only org owners can set other people's webhooks");

  const supabase = await createAdminClient();

  const { error: updateError } = await supabase
    .from("people")
    .update({ chat_webhook_url: url || null })
    .eq("id", personId);

  if (updateError) {
    return error("Failed to save webhook URL");
  }

  return success(undefined);
}

/**
 * Test a webhook URL by sending a test message
 */
export async function testWebhookUrl(url: string): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) return error("Not authenticated");

  const supabase = await createAdminClient();
  const { data: org } = await supabase
    .from("organizations")
    .select("name")
    .eq("id", ctx.orgId)
    .single();
  const orgName = org?.name || "OKR System";

  const sent = await sendToGoogleChat(url, `Test notification from ${orgName}`);
  return sent
    ? success(undefined)
    : error("Failed to send test message. Check the webhook URL.");
}

// ============================================================
// In-App Notification Actions
// ============================================================

export interface GetNotificationsOptions {
  type?: string;
  unreadOnly?: boolean;
  // Explicit read-status filter for the Inbox tabs: true → read only,
  // false → unread only, undefined → all. Takes precedence over unreadOnly.
  isRead?: boolean;
  limit?: number;
  offset?: number;
}

/**
 * Get notifications with pagination and filtering.
 */
export async function getNotifications(
  options: GetNotificationsOptions = {},
): Promise<{ notifications: Notification[]; total: number }> {
  const user = await getCurrentUser();
  if (!user) return { notifications: [], total: 0 };

  const supabase = await createAdminClient();
  const { type, unreadOnly, isRead, limit = 20, offset = 0 } = options;

  let query = supabase
    .from("notifications")
    .select("*", { count: "exact" })
    .eq("person_id", user.id)
    .eq("org_id", user.org_id)
    .order("created_at", { ascending: false });

  // Explicit read-status filter (Inbox tabs) wins; fall back to unreadOnly.
  if (isRead !== undefined) {
    query = query.eq("is_read", isRead);
  } else if (unreadOnly) {
    query = query.eq("is_read", false);
  }

  if (type) {
    query = query.eq("type", type);
  }

  query = query.range(offset, offset + limit - 1);

  const { data, count, error: queryError } = await query;

  if (queryError) {
    console.error("Error fetching notifications:", queryError);
    return { notifications: [], total: 0 };
  }

  return {
    notifications: (data || []) as Notification[],
    total: count || 0,
  };
}

/**
 * Get the count of unread notifications for the current user.
 */
export async function getUnreadCount(): Promise<number> {
  const user = await getCurrentUser();
  if (!user) return 0;

  const supabase = await createAdminClient();

  const { count, error: queryError } = await supabase
    .from("notifications")
    .select("*", { count: "exact", head: true })
    .eq("person_id", user.id)
    .eq("org_id", user.org_id)
    .eq("is_read", false);

  if (queryError) {
    console.error("Error fetching unread count:", queryError);
    return 0;
  }

  return count || 0;
}

/**
 * Get recent notifications for the current user.
 */
export async function getRecentNotifications(
  limit: number = 10,
  unreadOnly: boolean = false,
): Promise<Notification[]> {
  const user = await getCurrentUser();
  if (!user) return [];

  const supabase = await createAdminClient();

  let query = supabase
    .from("notifications")
    .select("*")
    .eq("person_id", user.id)
    .eq("org_id", user.org_id);

  if (unreadOnly) {
    query = query.eq("is_read", false);
  }

  const { data, error: queryError } = await query
    .order("created_at", { ascending: false })
    .limit(limit);

  if (queryError) {
    console.error("Error fetching notifications:", queryError);
    return [];
  }

  return (data || []) as Notification[];
}

/**
 * Mark a single notification as read.
 */
export async function markAsRead(id: string): Promise<ActionResult<void>> {
  const user = await getCurrentUser();
  if (!user) return error("Not authenticated");

  const supabase = await createAdminClient();

  const { error: updateError } = await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("id", id)
    .eq("person_id", user.id);

  if (updateError) {
    console.error("Error marking notification as read:", updateError);
    return error("Failed to mark as read");
  }

  return success(undefined);
}

/**
 * Mark all notifications as read for the current user.
 */
export async function markAllAsRead(): Promise<ActionResult<void>> {
  const user = await getCurrentUser();
  if (!user) return error("Not authenticated");

  const supabase = await createAdminClient();

  const { error: updateError } = await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("person_id", user.id)
    .eq("org_id", user.org_id)
    .eq("is_read", false);

  if (updateError) {
    console.error("Error marking all as read:", updateError);
    return error("Failed to mark all as read");
  }

  return success(undefined);
}

/**
 * Create an in-app notification and also send via Google Chat webhook (dual delivery).
 * Respects user's notification preferences - skips if type is disabled.
 * Uses admin client to bypass RLS for inserts.
 */
export async function createNotification(
  personId: string,
  orgId: string,
  type: NotificationType,
  title: string,
  body?: string,
  link?: string,
  emailContext?: {
    event: WorkspaceEmailEvent;
    actorName?: string;
    pageTitle: string;
    pageUrl: string;
  },
): Promise<void> {
  const supabase = await createAdminClient();

  // Check user's notification preferences
  const { data: person } = await supabase
    .from("people")
    .select("notification_preferences, name, email")
    .eq("id", personId)
    .single();

  const prefs =
    person?.notification_preferences as NotificationPreferences | null;

  let wasInserted = false;

  // In-app notification: respect preferences
  if (isNotificationEnabled(prefs, type)) {
    // Dedup: skip if same person+type+link was notified in the last 5 minutes
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const dupQuery = supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("person_id", personId)
      .eq("type", type)
      .gte("created_at", fiveMinAgo);

    if (link) {
      dupQuery.eq("link", link);
    }

    const { count: dupCount } = await dupQuery;

    if ((dupCount ?? 0) > 0) {
      // Duplicate detected, skip in-app notification
    } else {
      const { error: insertError } = await supabase
        .from("notifications")
        .insert({
          org_id: orgId,
          person_id: personId,
          type,
          title,
          body: body || null,
          link: link || null,
        });

      if (insertError) {
        console.error("Error creating notification:", insertError);
      } else {
        wasInserted = true;
      }
    }
  }

  // Google Chat webhook: always send (separate channel, user can remove webhook to opt out)
  const chatMessage = body ? `${title}\n${body}` : title;
  notifyPerson(supabase, personId, chatMessage);

  // Email: only fires when a fresh in-app notif was inserted (same 5-min dedup gate)
  // and only when emailContext is provided by the caller
  if (wasInserted && emailContext && person?.email) {
    console.log(
      `[workspaceEmail:${emailContext.event}] sending to`,
      person.email,
    );
    const ok = await sendWorkspaceNotificationEmail({
      event: emailContext.event,
      to: person.email,
      assigneeName: person.name || "there",
      actorName: emailContext.actorName,
      pageTitle: emailContext.pageTitle,
      pageUrl: emailContext.pageUrl,
    });
    console.log(`[workspaceEmail:${emailContext.event}] sent:`, ok);
  }
}

/**
 * Send a workspace alert to the workspace Google Chat channel.
 * Called from client components when workspace events happen.
 */
export async function sendWorkspaceAlert(
  orgId: string,
  event: "mention" | "comment" | "assignment",
  actorName: string,
  targetPersonIds: string[],
  pageTitle: string,
  pageLink?: string,
): Promise<void> {
  console.log("[sendWorkspaceAlert] invoked", {
    orgId,
    event,
    actorName,
    targetPersonIds,
    pageTitle,
  });
  const supabase = await createAdminClient();

  const mentions =
    targetPersonIds.length > 0
      ? await getMentionTags(supabase, targetPersonIds)
      : "";

  let message = "";
  switch (event) {
    case "mention":
      message = `*${actorName}* mentioned ${mentions} in "${pageTitle}"`;
      break;
    case "comment":
      message = `*${actorName}* commented${mentions ? ` (mentioned ${mentions})` : ""} on "${pageTitle}"`;
      break;
    case "assignment":
      message = `*${actorName}* assigned ${mentions} in "${pageTitle}"`;
      break;
  }

  if (pageLink) {
    message += `\n${pageLink}`;
  }

  console.log("[sendWorkspaceAlert] posting to workspace channel:", message);
  await notifyWorkspaceChannel(supabase, orgId, message);

  // Fan-out: also DM each tagged person via the shared chat.bot
  // service account. Uses people.google_chat_id (populated by
  // syncGoogleChatIds) so the user doesn't have to paste a personal
  // webhook. Per-person message is phrased in second person so it
  // reads like a direct ping rather than the channel-style "X
  // mentioned @You in 'Y'".
  //
  // Silent no-op when:
  //   - GOOGLE_SERVICE_ACCOUNT_* env vars aren't configured
  //   - the recipient's google_chat_id isn't synced yet
  //   - the Chat App isn't available to the recipient's org
  // (each failure logs but doesn't block the others)
  const linkSuffix = pageLink ? `\n${pageLink}` : "";
  await Promise.all(
    targetPersonIds.map(async (personId) => {
      let personalMessage = "";
      switch (event) {
        case "mention":
          personalMessage = `*${actorName}* mentioned you in "${pageTitle}"`;
          break;
        case "comment":
          personalMessage = `*${actorName}* commented on "${pageTitle}" and mentioned you`;
          break;
        case "assignment":
          personalMessage = `*${actorName}* assigned you in "${pageTitle}"`;
          break;
      }
      try {
        await sendDmViaChatApiByPersonId(
          supabase,
          personId,
          personalMessage + linkSuffix,
        );
      } catch (err) {
        console.warn(
          `[sendWorkspaceAlert] DM to ${personId} failed:`,
          err,
        );
      }
    }),
  );
  console.log("[sendWorkspaceAlert] done");
}

/**
 * Get the current user's notification preferences.
 */
export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const user = await getCurrentUser();
  if (!user) return {};

  const supabase = await createAdminClient();

  const { data } = await supabase
    .from("people")
    .select("notification_preferences")
    .eq("id", user.id)
    .single();

  return (data?.notification_preferences as NotificationPreferences) || {};
}

/**
 * Save the current user's notification preferences.
 */
export async function saveNotificationPreferences(
  prefs: NotificationPreferences,
): Promise<ActionResult<void>> {
  const user = await getCurrentUser();
  if (!user) return error("Not authenticated");

  const supabase = await createAdminClient();

  const { error: updateError } = await supabase
    .from("people")
    .update({ notification_preferences: prefs })
    .eq("id", user.id);

  if (updateError) {
    console.error("Error saving notification preferences:", updateError);
    return error("Failed to save preferences");
  }

  return success(undefined);
}

// ============================================================
// Support Contact & Issue Reporting
// ============================================================

/**
 * Get the org's support contact person ID
 */
export async function getSupportContactId(): Promise<string | null> {
  const ctx = await getServerContext();
  if (!ctx) return null;

  const supabase = await createAdminClient();
  const { data } = await supabase
    .from("organizations")
    .select("settings")
    .eq("id", ctx.orgId)
    .single();

  return (
    (data?.settings as Record<string, string> | null)?.support_contact_id ??
    null
  );
}

/**
 * Save the org's support contact person ID (org_owner only)
 */
export async function saveSupportContactId(
  personId: string | null,
): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) return error("Not authenticated");
  if (!isOwner(ctx))
    return error("Only org owners can set the support contact");

  const supabase = await createAdminClient();

  const { data: org } = await supabase
    .from("organizations")
    .select("settings")
    .eq("id", ctx.orgId)
    .single();

  const currentSettings = (org?.settings as Record<string, unknown>) || {};

  const { error: updateError } = await supabase
    .from("organizations")
    .update({
      settings: { ...currentSettings, support_contact_id: personId || null },
    })
    .eq("id", ctx.orgId);

  if (updateError) {
    return error("Failed to save support contact");
  }

  return success(undefined);
}

/**
 * Submit an issue report to the support contact.
 * Sends Google Chat ping + in-app notification.
 */
export async function submitIssueReport(input: {
  type: string;
  message: string;
  pageUrl: string;
}): Promise<ActionResult<void>> {
  const ctx = await getServerContext();
  if (!ctx) return error("Not authenticated");

  const supabase = await createAdminClient();

  // Get support contact from org settings
  const { data: org } = await supabase
    .from("organizations")
    .select("settings")
    .eq("id", ctx.orgId)
    .single();

  const settings = org?.settings as Record<string, string> | null;
  let targetPersonId = settings?.support_contact_id;

  // Fallback to org owner if no support contact set
  if (!targetPersonId) {
    const { data: owner } = await supabase
      .from("people")
      .select("id")
      .eq("org_id", ctx.orgId)
      .eq("role", "org_owner")
      .limit(1)
      .single();
    targetPersonId = owner?.id;
  }

  if (!targetPersonId) {
    return error("No support contact configured");
  }

  // Get reporter name
  const { data: reporter } = await supabase
    .from("people")
    .select("name")
    .eq("id", ctx.personId)
    .single();
  const reporterName = reporter?.name || "Someone";

  const title = `Issue Report: ${input.type}`;

  // In-app notification + Google Chat DM (createNotification handles both)
  await createNotification(
    targetPersonId,
    ctx.orgId,
    "task_assigned",
    title,
    `*${reporterName}*: ${input.message}`,
    input.pageUrl,
  );

  return success(undefined);
}

// ============================================================
// Google Chat ID Sync
// ============================================================

/**
 * Sync Google Chat IDs for all org people by matching email to space members.
 * Org owner only.
 */
export async function syncGoogleChatIdsAction(): Promise<
  ActionResult<{ updated: number; matched: string[]; unmatched: string[] }>
> {
  const ctx = await getServerContext();
  if (!ctx) return error("Not authenticated");
  if (!isOwner(ctx)) return error("Only org owners can sync Google Chat IDs");

  const supabase = await createAdminClient();
  const result = await syncGoogleChatIdsCore(supabase, ctx.orgId);

  if (result.updated === 0 && result.matched.length === 0) {
    return error(
      "No matches found. Make sure the channel webhook is set and people's emails match their Google Chat accounts.",
    );
  }

  return success(result);
}
