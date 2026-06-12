import { SupabaseClient } from "@supabase/supabase-js";
import { GoogleAuth } from "google-auth-library";

// Cached auth client
let authClient: GoogleAuth | null = null;

/**
 * Get Google Auth client for Chat API.
 * Uses service account credentials from env vars.
 */
function getGoogleAuth(): GoogleAuth | null {
  if (authClient) return authClient;

  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!email || !key) return null;

  authClient = new GoogleAuth({
    credentials: { client_email: email, private_key: key },
    scopes: ["https://www.googleapis.com/auth/chat.bot"],
  });

  return authClient;
}

/**
 * Extract space name from a Google Chat webhook URL.
 * e.g. "https://chat.googleapis.com/v1/spaces/AAQALe8LxuE/messages?..." → "spaces/AAQALe8LxuE"
 */
function extractSpaceName(webhookUrl: string): string | null {
  const match = webhookUrl.match(/\/spaces\/([^/]+)/);
  return match ? `spaces/${match[1]}` : null;
}

/**
 * Send a message via Google Chat API (supports @mentions).
 * Falls back to webhook if Chat API is not configured.
 */
async function sendViaChatApi(
  spaceName: string,
  message: string,
): Promise<boolean> {
  try {
    const auth = getGoogleAuth();
    if (!auth) return false;

    const client = await auth.getClient();
    const token = await client.getAccessToken();

    if (!token.token) {
      console.error("Failed to get Google Chat API access token");
      return false;
    }

    const res = await fetch(
      `https://chat.googleapis.com/v1/${spaceName}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ text: message }),
      },
    );

    if (!res.ok) {
      console.error(
        `Google Chat API failed (${res.status}): ${await res.text()}`,
      );
      return false;
    }

    return true;
  } catch (err) {
    console.error("Google Chat API error:", err);
    return false;
  }
}

/**
 * Send a plain text message to a Google Chat webhook.
 * Fire-and-forget: errors are logged but never thrown.
 */
export async function sendToGoogleChat(
  webhookUrl: string,
  message: string,
): Promise<boolean> {
  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: message }),
    });
    if (!res.ok) {
      console.error(
        `Google Chat webhook failed (${res.status}): ${await res.text()}`,
      );
      return false;
    }
    return true;
  } catch (err) {
    console.error("Google Chat webhook error:", err);
    return false;
  }
}

/**
 * Get the org's webhook URL and extract space name.
 */
export async function getOrgSpaceInfo(
  supabase: SupabaseClient,
  orgId: string,
): Promise<{ webhookUrl: string | null; spaceName: string | null }> {
  const { data } = await supabase
    .from("organizations")
    .select("settings")
    .eq("id", orgId)
    .single();

  const settings = data?.settings as Record<string, string> | null;
  const webhookUrl = settings?.chat_channel_webhook_url ?? null;
  const spaceName = webhookUrl ? extractSpaceName(webhookUrl) : null;

  return { webhookUrl, spaceName };
}

/**
 * Send a notification to the org's channel.
 * Uses Chat API if configured (supports @mentions), falls back to webhook.
 */
export async function notifyChannel(
  supabase: SupabaseClient,
  orgId: string,
  message: string,
): Promise<void> {
  const { webhookUrl, spaceName } = await getOrgSpaceInfo(supabase, orgId);

  if (!webhookUrl) return;

  // Try Chat API first (supports @mentions)
  if (spaceName) {
    const sent = await sendViaChatApi(spaceName, message);
    if (sent) return;
  }

  // Fall back to webhook (no @mention support)
  await sendToGoogleChat(webhookUrl, message);
}

/**
 * Send a notification to the org's workspace channel.
 *
 * Workspace notifications (page comments, @mentions, page assignments) are a
 * different audience from OKR/standup notifications and routing them to the
 * same channel leaks editorial chatter into the operational Scrum channel.
 * If the org hasn't explicitly configured a workspace channel webhook, stay
 * silent rather than falling back to `chat_channel_webhook_url` (the OKR
 * channel).
 */
export async function notifyWorkspaceChannel(
  supabase: SupabaseClient,
  orgId: string,
  message: string,
): Promise<void> {
  const { data, error } = await supabase
    .from("organizations")
    .select("settings")
    .eq("id", orgId)
    .single();

  if (error) {
    console.error("[notifyWorkspaceChannel] failed to load org:", error);
    return;
  }

  const settings = data?.settings as Record<string, string> | null;
  const webhookUrl = settings?.workspace_channel_webhook_url ?? null;

  console.log("[notifyWorkspaceChannel]", {
    orgId,
    hasWebhook: !!webhookUrl,
  });

  if (!webhookUrl) return;

  const spaceName = extractSpaceName(webhookUrl);

  if (spaceName) {
    const sent = await sendViaChatApi(spaceName, message);
    console.log("[notifyWorkspaceChannel] Chat API attempt result:", sent);
    if (sent) return;
  }

  console.log("[notifyWorkspaceChannel] falling back to webhook POST");
  await sendToGoogleChat(webhookUrl, message);
}

/**
 * Build Google Chat mention tag for a person.
 * Uses google_chat_id from DB if available, falls back to @name.
 */
export function mentionPerson(
  name: string,
  googleChatId: string | null,
): string {
  if (googleChatId) {
    return `<${googleChatId}>`;
  }
  return `@${name}`;
}

/**
 * Look up person IDs and return Google Chat mention tags.
 */
export async function getMentionTags(
  supabase: SupabaseClient,
  personIds: string[],
): Promise<string> {
  if (personIds.length === 0) return "";

  const { data } = await supabase
    .from("people")
    .select("name, google_chat_id")
    .in("id", personIds)
    .eq("is_active", true);

  if (!data?.length) return "";

  return data.map((p) => mentionPerson(p.name, p.google_chat_id)).join(" ");
}

/**
 * Look up team members and return mention tags.
 */
export async function getTeamMentionTags(
  supabase: SupabaseClient,
  teamId: string,
): Promise<string> {
  const { data } = await supabase
    .from("person_teams")
    .select(
      "person:people!person_teams_person_id_fkey(name, google_chat_id, is_active)",
    )
    .eq("team_id", teamId)
    .is("left_team_at", null);

  if (!data?.length) return "";

  return data
    .map((pt) => {
      const person = pt.person as unknown as {
        name: string;
        google_chat_id: string | null;
        is_active: boolean;
      } | null;
      return person?.is_active
        ? mentionPerson(person.name, person.google_chat_id)
        : null;
    })
    .filter(Boolean)
    .join(" ");
}

/**
 * Fetch members from a Google Chat space using the Chat API.
 * Returns array of { displayName, email, userId }.
 */
export async function fetchSpaceMembers(
  spaceName: string,
): Promise<{ displayName: string; email: string; userId: string }[]> {
  const auth = getGoogleAuth();
  if (!auth) return [];

  try {
    const client = await auth.getClient();
    const token = await client.getAccessToken();
    if (!token.token) return [];

    const members: { displayName: string; email: string; userId: string }[] =
      [];
    let pageToken = "";

    do {
      const url = new URL(
        `https://chat.googleapis.com/v1/${spaceName}/members`,
      );
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      url.searchParams.set("pageSize", "100");

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token.token}` },
      });

      if (!res.ok) {
        console.error(
          `Failed to fetch space members (${res.status}): ${await res.text()}`,
        );
        break;
      }

      const data = await res.json();
      const memberships = data.memberships || [];

      for (const m of memberships) {
        const member = m.member;
        if (member?.type === "HUMAN" && member.name) {
          members.push({
            displayName: member.displayName || "",
            email: (member.email || "").toLowerCase(),
            userId: member.name, // e.g. "users/123456"
          });
        }
      }

      pageToken = data.nextPageToken || "";
    } while (pageToken);

    return members;
  } catch (err) {
    console.error("Error fetching space members:", err);
    return [];
  }
}

/**
 * Sync Google Chat IDs for all org members by matching email or display name.
 * Returns count of updated records.
 */
export async function syncGoogleChatIds(
  supabase: SupabaseClient,
  orgId: string,
): Promise<{ updated: number; matched: string[]; unmatched: string[] }> {
  // Get org's channel webhook to extract space name
  const { spaceName } = await getOrgSpaceInfo(supabase, orgId);
  if (!spaceName) {
    return { updated: 0, matched: [], unmatched: [] };
  }

  // Fetch space members
  const spaceMembers = await fetchSpaceMembers(spaceName);
  if (spaceMembers.length === 0) {
    return { updated: 0, matched: [], unmatched: [] };
  }

  // Get all active people in this org
  const { data: people } = await supabase
    .from("people")
    .select("id, name, email")
    .eq("org_id", orgId)
    .eq("is_active", true);

  if (!people?.length) {
    return { updated: 0, matched: [], unmatched: [] };
  }

  // Build lookup maps from space members
  const emailToUserId = new Map<string, string>();
  const nameToUserId = new Map<string, string>();
  const spaceMembersList: { name: string; userId: string }[] = [];
  for (const m of spaceMembers) {
    if (m.email) emailToUserId.set(m.email, m.userId);
    if (m.displayName) {
      const lower = m.displayName.toLowerCase();
      nameToUserId.set(lower, m.userId);
      spaceMembersList.push({ name: lower, userId: m.userId });
    }
  }

  // Fuzzy match: check if names share first or last name parts
  function fuzzyMatchName(dbName: string): string | undefined {
    const dbParts = dbName.toLowerCase().split(/\s+/);
    for (const member of spaceMembersList) {
      const chatParts = member.name.split(/\s+/);
      // Check if DB name is contained in chat name or vice versa
      if (member.name.includes(dbName.toLowerCase())) return member.userId;
      if (dbName.toLowerCase().includes(member.name)) return member.userId;
      // Check if first+last name match (handles "Hammad Mushtaq" vs "Muhammad Hammad Mushtaq")
      const commonParts = dbParts.filter((p) => chatParts.includes(p));
      if (commonParts.length >= 2) return member.userId;
      // Check if last names match and first name is partial
      if (
        dbParts.length >= 2 &&
        chatParts.length >= 2 &&
        dbParts[dbParts.length - 1] === chatParts[chatParts.length - 1] &&
        chatParts.some((cp) =>
          dbParts.some((dp) => cp.includes(dp) || dp.includes(cp)),
        )
      ) {
        return member.userId;
      }
    }
    return undefined;
  }

  let updated = 0;
  const matched: string[] = [];
  const unmatched: string[] = [];

  for (const person of people) {
    const email = (person.email || "").toLowerCase();
    const name = (person.name || "").toLowerCase();
    // Try email match, then exact name, then fuzzy name match
    const userId =
      emailToUserId.get(email) ||
      nameToUserId.get(name) ||
      fuzzyMatchName(person.name);

    if (userId) {
      const { error } = await supabase
        .from("people")
        .update({ google_chat_id: userId })
        .eq("id", person.id);

      if (!error) {
        updated++;
        matched.push(person.name);
      }
    } else {
      unmatched.push(person.name);
    }
  }

  return { updated, matched, unmatched };
}

/**
 * Send a notification to a person's personal webhook.
 * Looks up the webhook URL from people.chat_webhook_url.
 *
 * Note: this is the OKR / standup path. The shared service-account
 * Chat API DM helper (`sendDmViaChatApiByPersonId`) below is
 * intentionally separate so the workspace mention/comment/
 * assignment flow can DM users without touching this function.
 */
export async function notifyPerson(
  supabase: SupabaseClient,
  personId: string,
  message: string,
): Promise<void> {
  const { data } = await supabase
    .from("people")
    .select("chat_webhook_url")
    .eq("id", personId)
    .single();

  const webhookUrl = data?.chat_webhook_url as string | null;

  if (webhookUrl) {
    await sendToGoogleChat(webhookUrl, message);
  }
}

/**
 * Workspace-only DM helper. Uses the shared `chat.bot` service-
 * account credentials that already power channel notifications, so
 * the recipient doesn't need to paste a personal webhook URL —
 * `syncGoogleChatIds` populates `people.google_chat_id` once and
 * from then on the bot can DM them. Silent no-op when the user
 * isn't yet synced, when the Chat App env vars are missing, or
 * when the Google Chat API rejects the request (e.g. the bot
 * isn't installed for that user). All failures log; none throw.
 *
 * Scope on purpose narrow — DO NOT call this from OKR / standup
 * paths; they have their own `notifyPerson` flow that respects
 * the per-user webhook setting. This function is for the workspace
 * mention / comment / assignment trio only.
 */
export async function sendDmViaChatApiByPersonId(
  supabase: SupabaseClient,
  personId: string,
  message: string,
): Promise<void> {
  const { data } = await supabase
    .from("people")
    .select("google_chat_id")
    .eq("id", personId)
    .maybeSingle();

  const googleChatId = (data?.google_chat_id as string | null) ?? null;
  if (!googleChatId) return;

  const auth = getGoogleAuth();
  if (!auth) return;
  try {
    const client = await auth.getClient();
    let token;
    try {
      token = await client.getAccessToken();
    } catch (tokErr) {
      // Surface the underlying OAuth body — gaxios wraps it on the
      // error object, so without this the caller sees a bare "code:
      // 400" with no clue whether the failure is invalid_grant
      // (bad key), invalid_scope, project-disabled, etc.
      const e = tokErr as {
        response?: { data?: unknown };
        cause?: { response?: { data?: unknown } };
        message?: string;
      };
      console.error(
        "[workspace DM] getAccessToken failed:",
        e.response?.data ?? e.cause?.response?.data ?? e.message ?? tokErr,
      );
      return;
    }
    if (!token.token) return;

    // 1) Look up existing DM space with this user.
    let spaceName: string | null = null;
    const findRes = await fetch(
      `https://chat.googleapis.com/v1/spaces:findDirectMessage?name=${encodeURIComponent(googleChatId)}`,
      { headers: { Authorization: `Bearer ${token.token}` } },
    );
    if (findRes.ok) {
      spaceName =
        ((await findRes.json()) as { name?: string }).name ?? null;
    } else if (findRes.status === 404) {
      // 2) No DM yet — create via spaces.setup. Works as long as
      // the user has the bot available in their org (per the
      // Chat App's Visibility settings).
      const setupRes = await fetch(
        "https://chat.googleapis.com/v1/spaces:setup",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            space: { spaceType: "DIRECT_MESSAGE" },
            memberships: [
              { member: { name: googleChatId, type: "HUMAN" } },
            ],
          }),
        },
      );
      if (!setupRes.ok) {
        console.error(
          `[workspace DM] spaces.setup ${setupRes.status} for ${googleChatId}: ${await setupRes.text()}`,
        );
        return;
      }
      spaceName =
        ((await setupRes.json()) as { name?: string }).name ?? null;
    } else {
      console.error(
        `[workspace DM] findDirectMessage ${findRes.status} for ${googleChatId}: ${await findRes.text()}`,
      );
      return;
    }
    if (!spaceName) return;

    // 3) Post the message to that DM.
    const msgRes = await fetch(
      `https://chat.googleapis.com/v1/${spaceName}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ text: message }),
      },
    );
    if (!msgRes.ok) {
      console.error(
        `[workspace DM] send ${msgRes.status} in ${spaceName}: ${await msgRes.text()}`,
      );
    }
  } catch (err) {
    console.error("[workspace DM] error", err);
  }
}
