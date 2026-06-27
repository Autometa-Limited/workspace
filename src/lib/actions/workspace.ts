"use server";

import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser, getCurrentUserForOrg } from "@/lib/data/common";
import { applyRollup, parseRollupConfig } from "@/lib/utils/rollup";
import { extractPageMentionsWithBlocks } from "@/lib/utils/backlinks";
import { defaultRowTitle } from "@/lib/utils/row-title";
import {
  dedupeImageBlocks,
  type WorkspaceImage,
} from "@/lib/utils/workspace-images";
import { loadPageContentFromBlocks } from "@/lib/utils/blocks-to-content";
import {
  hasAnyInlineContent,
  legacyContentToBlockNote,
} from "@/lib/utils/legacy-to-blocknote";
import { isFlagEnabled, trackMigrationCall } from "@/lib/migration-flags";
import { createNotification } from "@/lib/workspace/notify";
import type { Json } from "@/lib/types/database";

// ============================================================
// Types
// ============================================================

export type TeamspaceVisibility = "public" | "team" | "private" | "members";

export interface WorkspaceTeamspace {
  id: string;
  org_id: string;
  name: string;
  icon: string | null;
  description: string | null;
  position: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  visibility: TeamspaceVisibility;
  team_id: string | null;
}

export interface WorkspacePage {
  id: string;
  org_id: string;
  title: string;
  icon: string | null;
  cover_url: string | null;
  // Optional: omitted from sidebar/tree queries for perf — present on full page fetches
  content?: unknown[];
  // Trailing editor content for pages that host an inline database.
  // Also optional because sidebar/tree queries skip it.
  content_after?: unknown[];
  // Monotonic stamp bumped ONLY by external (non-editor) content writes — MCP
  // tools writing page.content. The editor compares it against the rev it last
  // seeded the Yjs room from and force-reseeds when the DB is newer, so an MCP
  // edit wins over a stale/cached room. 0 = never externally written.
  content_external_rev?: number;
  parent_id: string | null;
  teamspace_id: string | null;
  page_type: "page" | "database" | "database_row";
  created_by: string | null;
  // Optional: only populated by selects that explicitly include it.
  // Auto-property render falls back to created_by when missing.
  last_edited_by?: string | null;
  position: number;
  is_archived: boolean;
  // Notion-style page lock. When true, edit-side server actions
  // reject writes (canEditWorkspacePage short-circuits on this) and
  // the editor renders read-only regardless of viewer_access.
  is_locked?: boolean;
  // Per-page display preferences (Notion's "Customize page"). Optional
  // so older callers that fetched the row before the column existed
  // continue to type-check.
  customize?: PageCustomize | null;
  created_at: string;
  updated_at: string;
  // Set by getWorkspacePage based on the resolved page permission +
  // teamspace ACL. Drives client-side edit gating: "admin" / "edit" can
  // mutate the page, "comment" can leave comments only, "read" is view-
  // only. Org owners and teamspace-only access default to admin/edit
  // respectively; explicit page_permissions rows can downgrade.
  viewer_access?: "admin" | "edit" | "comment" | "read";
  // Set by getWorkspacePage when the Phase 4a workspace_blocks read
  // throws and we serve the legacy JSONB mirror instead. JSONB stays
  // fresh because updatePageContent still writes to it (the trigger
  // mirrors into workspace_blocks), so the data is correct — but the
  // canonical block read path is broken and we want the UI to surface
  // a subtle "limited mode" hint instead of pretending nothing went
  // wrong.
  _blockReadFallback?: boolean;
}

export interface DatabaseProperty {
  id: string;
  database_id: string;
  name: string;
  type: string;
  options: Record<string, unknown>;
  position: number;
}

export interface DatabaseRowValue {
  id: string;
  row_id: string;
  property_id: string;
  value: unknown;
}

export interface DatabaseView {
  id: string;
  database_id: string;
  name: string;
  type: "table" | "board" | "calendar" | "gallery" | "list" | "timeline";
  config: Record<string, unknown>;
  position: number;
}

// ============================================================
// Teamspaces
// ============================================================

export async function getTeamspaces(
  orgId: string,
): Promise<WorkspaceTeamspace[]> {
  // getCurrentUser uses cookies(); on routes without a usable cookie
  // context (build-time prerender, edge fallthrough, etc.) it panics
  // under Next.js 16 + Turbopack. Wrap to fail open: when we can't
  // resolve the user we return all rows — page-level enforcement in
  // getWorkspacePage still gates direct page access.
  const supabase = await createAdminClient();
  // The teamspaces fetch only needs orgId, so run it in parallel with the
  // (cross-region, multi-query) getCurrentUser resolution instead of after it —
  // saves a whole round-trip on every sidebar render.
  const [user, teamspacesResult] = await Promise.all([
    getCurrentUser().catch(() => null),
    supabase
      .from("workspace_teamspaces")
      .select("*")
      .eq("org_id", orgId)
      .order("position"),
  ]);
  const { data, error } = teamspacesResult;

  if (error) {
    console.error("Error fetching teamspaces:", error);
    return [];
  }

  // No user context → return everything; the sidebar will only render
  // for authenticated requests anyway. Defensive against cookie-less
  // calling contexts.
  if (!user) return (data ?? []) as WorkspaceTeamspace[];

  // Single round-trip for "members"-mode access: pull every teamspace
  // this person is explicitly added to and union it into the filter.
  // Avoids per-row queries inside the .filter() loop.
  const { data: memberRows } = await supabase
    .from("workspace_teamspace_members")
    .select("teamspace_id, expires_at")
    .eq("person_id", user.id);
  // Time-limited access: a member row whose expires_at is in the past no longer
  // grants visibility (auto-revoke on read).
  const nowIsoTs = new Date().toISOString();
  const memberTeamspaceIds = new Set(
    (memberRows ?? [])
      .filter((r) => !r.expires_at || (r.expires_at as string) > nowIsoTs)
      .map((r) => r.teamspace_id as string),
  );

  // Apply visibility filter:
  //   public  → everyone
  //   team    → only members of the linked OKR team
  //   private → only the creator
  //   members → only people in the workspace_teamspace_members junction
  // Org_owners always see everything (admin override) so they can manage
  // visibility settings even on teamspaces they're not a member of.
  const userTeamIds = new Set(user.team_ids ?? []);
  const isOwner = user.role === "org_owner";
  const visible = (data ?? []).filter((ts) => {
    if (isOwner) return true;
    if (ts.visibility === "public") return true;
    if (ts.visibility === "private") return ts.created_by === user.id;
    if (ts.visibility === "team")
      return ts.team_id && userTeamIds.has(ts.team_id);
    if (ts.visibility === "members") return memberTeamspaceIds.has(ts.id);
    return false;
  });

  return visible as WorkspaceTeamspace[];
}

/**
 * Pages the current user can access via an explicit page_permissions
 * grant (user / team / public principal) but doesn't already see via
 * teamspace ACL. Drives the sidebar's "Shared with me" section so a
 * page shared with you outside your teamspaces still has a navigation
 * entry instead of only being reachable by URL.
 *
 * Returns minimal page shape (id, title, icon, page_type, parent_id)
 * — the sidebar doesn't need content or full metadata. Filters out
 * archived pages and pages with `none` (explicit revoke). Org_owners
 * see no entries here because they already have access to everything
 * via the teamspace path; the section would just duplicate the tree.
 */
export async function getSharedWithMePages(orgId: string): Promise<
  Array<{
    id: string;
    title: string;
    icon: string | null;
    page_type: string;
    parent_id: string | null;
  }>
> {
  let user: Awaited<ReturnType<typeof getCurrentUser>> = null;
  try {
    user = await getCurrentUser();
  } catch {
    user = null;
  }
  if (!user) return [];
  // Org owners already see everything via the teamspace path. Skip
  // the extra query so the sidebar doesn't waste time on a no-op
  // calculation on every render.
  if (user.role === "org_owner") return [];

  const supabase = await createAdminClient();

  const teamIds = user.team_ids ?? [];
  // Pull all rows where THIS user could plausibly have a grant — one
  // round-trip, dedupe + filter in app. principal_type=public matches
  // every user so we always include those rows.
  const orFilters: string[] = [
    `principal_type.eq.public`,
    `and(principal_type.eq.user,principal_id.eq.${user.id})`,
  ];
  if (teamIds.length > 0) {
    orFilters.push(
      `and(principal_type.eq.team,principal_id.in.(${teamIds.join(",")}))`,
    );
  }
  const { data: perms, error: permsError } = await supabase
    .from("page_permissions")
    .select("page_id, access, expires_at")
    .eq("org_id", orgId)
    .or(orFilters.join(","));
  if (permsError) {
    console.error(
      "[getSharedWithMePages] permission lookup failed",
      permsError,
    );
    return [];
  }

  const now = Date.now();
  const grantedPageIds = new Set<string>();
  const revokedPageIds = new Set<string>();
  for (const p of (perms ?? []) as Array<{
    page_id: string;
    access: string;
    expires_at: string | null;
  }>) {
    if (p.expires_at && new Date(p.expires_at).getTime() < now) continue;
    if (p.access === "none") {
      revokedPageIds.add(p.page_id);
    } else {
      grantedPageIds.add(p.page_id);
    }
  }
  // Explicit `none` overrides any grant (Notion: revoke wins on the
  // same page). Strip those before resolving titles.
  for (const id of revokedPageIds) grantedPageIds.delete(id);
  if (grantedPageIds.size === 0) return [];

  const { data: pages, error: pagesError } = await supabase
    .from("workspace_pages")
    .select("id, title, icon, page_type, parent_id")
    .in("id", Array.from(grantedPageIds))
    .eq("is_archived", false)
    .eq("org_id", orgId)
    .order("title");
  if (pagesError) {
    console.error("[getSharedWithMePages] page lookup failed", pagesError);
    return [];
  }
  return (pages ?? []) as Array<{
    id: string;
    title: string;
    icon: string | null;
    page_type: string;
    parent_id: string | null;
  }>;
}

export async function createTeamspace(
  name: string,
  icon?: string | null,
  visibility: TeamspaceVisibility = "public",
  teamId: string | null = null,
  memberIds: string[] = [],
): Promise<WorkspaceTeamspace | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  // Schema CHECK constraint enforces this, but reject early so the caller
  // gets a clean null instead of a Postgres error.
  if (visibility === "team" && !teamId) {
    console.error("Cannot create team-visibility teamspace without team_id");
    return null;
  }
  if (visibility !== "team" && teamId) {
    teamId = null; // sanitise — don't carry stray team_id on public/private
  }
  // Members list is only meaningful in 'members' mode. For other modes,
  // ignore whatever the caller passed.
  const seedMemberIds = visibility === "members" ? memberIds : [];

  const supabase = await createAdminClient();

  const { data: last } = await supabase
    .from("workspace_teamspaces")
    .select("position")
    .eq("org_id", user.org_id)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data, error } = await supabase
    .from("workspace_teamspaces")
    .insert({
      org_id: user.org_id,
      name,
      icon: icon || null,
      position: (last?.position ?? 0) + 1,
      created_by: user.id,
      visibility,
      team_id: teamId,
    })
    .select()
    .single();

  if (error) {
    console.error("Error creating teamspace:", error);
    return null;
  }

  // Seed the members junction. Creator is always added so the
  // teamspace is reachable from their sidebar — otherwise an admin
  // who creates a 'members' teamspace without including themself
  // would be unable to find it again. Org_owners hit the override
  // path elsewhere, but this stays correct for non-owner directors.
  if (visibility === "members") {
    const ids = new Set<string>(seedMemberIds);
    ids.add(user.id);
    const rows = Array.from(ids).map((pid) => ({
      teamspace_id: data.id,
      person_id: pid,
      added_by: user.id,
      role: pid === user.id ? "owner" : "member",
    }));
    const { error: memberErr } = await supabase
      .from("workspace_teamspace_members")
      .insert(rows);
    if (memberErr) {
      console.error("Error seeding teamspace members:", memberErr);
      // Soft-fail: teamspace exists, members can still be added later
      // via the UI / addTeamspaceMember action.
    }
  }

  const { updateTag } = await import("next/cache");
  updateTag("teamspaces");
  return data as WorkspaceTeamspace;
}

// Add a person to a 'members'-visibility teamspace. Returns true if
// the row was inserted or already existed. Org_owner-only mutation.
export async function addTeamspaceMember(
  teamspaceId: string,
  personId: string,
  role: "owner" | "member" = "member",
  expiresAt: string | null = null,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();
  const { error } = await supabase.from("workspace_teamspace_members").upsert(
    {
      teamspace_id: teamspaceId,
      person_id: personId,
      added_by: user.id,
      role,
      expires_at: expiresAt,
    },
    { onConflict: "teamspace_id,person_id" },
  );
  if (error) {
    console.error("Error adding teamspace member:", error);
    return false;
  }

  // Notify the added person (skip self-adds). Best-effort — never block the add.
  if (personId !== user.id) {
    try {
      const { data: ts } = await supabase
        .from("workspace_teamspaces")
        .select("name")
        .eq("id", teamspaceId)
        .maybeSingle();
      const tsName = (ts?.name as string) || "a teamspace";
      await createNotification(
        personId,
        user.org_id,
        "workspace_invite",
        `Added to "${tsName}"`,
        `${user.name} added you to the "${tsName}" teamspace.`,
        "/workspace",
      );
    } catch (err) {
      console.error("addTeamspaceMember notify failed:", err);
    }
  }

  const { revalidatePath, updateTag } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");
  updateTag("teamspaces");
  return true;
}

// Change a member's teamspace role (owner / member). Signed-in + same-org
// scoped (mirrors the permissive add/remove model). Returns false on failure.
export async function setTeamspaceMemberRole(
  teamspaceId: string,
  personId: string,
  role: "owner" | "member",
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();
  // Org-scope: the teamspace must belong to the caller's org.
  const { data: ts } = await supabase
    .from("workspace_teamspaces")
    .select("org_id")
    .eq("id", teamspaceId)
    .maybeSingle();
  if (!ts || (ts.org_id as string) !== user.org_id) return false;

  const { error } = await supabase
    .from("workspace_teamspace_members")
    .update({ role })
    .eq("teamspace_id", teamspaceId)
    .eq("person_id", personId);
  if (error) {
    console.error("Error setting teamspace member role:", error);
    return false;
  }

  const { revalidatePath, updateTag } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");
  updateTag("teamspaces");
  return true;
}

// Set/clear a teamspace member's access expiry (null = permanent). Time-limited
// access auto-revokes on read once past (see getTeamspaces). Org-scoped.
export async function setTeamspaceMemberExpiry(
  teamspaceId: string,
  personId: string,
  expiresAt: string | null,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();
  const { data: ts } = await supabase
    .from("workspace_teamspaces")
    .select("org_id")
    .eq("id", teamspaceId)
    .maybeSingle();
  if (!ts || (ts.org_id as string) !== user.org_id) return false;

  const { error } = await supabase
    .from("workspace_teamspace_members")
    .update({ expires_at: expiresAt })
    .eq("teamspace_id", teamspaceId)
    .eq("person_id", personId);
  if (error) {
    console.error("Error setting teamspace member expiry:", error);
    return false;
  }

  const { revalidatePath, updateTag } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");
  updateTag("teamspaces");
  return true;
}

// Set/clear a workspace member's access expiry (null = permanent). Owner-only.
// A lazy sweep (resolveWorkspaceOrg) deactivates the person once past.
export async function setWorkspaceMemberExpiry(
  personId: string,
  expiresAt: string | null,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;
  if (user.role !== "org_owner") return false;
  if (personId === user.id) return false; // never time-limit yourself

  const supabase = await createAdminClient();
  // Scope: target must be in the caller's org.
  const { data: target } = await supabase
    .from("people")
    .select("id, org_id")
    .eq("id", personId)
    .maybeSingle();
  if (!target || (target.org_id as string) !== user.org_id) return false;

  const { error } = await supabase
    .from("people")
    .update({ access_expires_at: expiresAt })
    .eq("id", personId);
  if (error) {
    console.error("Error setting workspace member expiry:", error);
    return false;
  }
  return true;
}

// Remove a person from a 'members'-visibility teamspace. Returns true
// even if the row didn't exist — caller doesn't need to differentiate.
export async function removeTeamspaceMember(
  teamspaceId: string,
  personId: string,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();
  const { error } = await supabase
    .from("workspace_teamspace_members")
    .delete()
    .eq("teamspace_id", teamspaceId)
    .eq("person_id", personId);
  if (error) {
    console.error("Error removing teamspace member:", error);
    return false;
  }

  const { revalidatePath, updateTag } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");
  updateTag("teamspaces");
  return true;
}

// Read the explicit members of a 'members'-visibility teamspace, plus
// who added each one and when. Returned shape is friendly for a
// member-picker UI; org_owners always get the full list.
export async function getTeamspaceMembers(teamspaceId: string): Promise<
  Array<{
    person_id: string;
    name: string;
    email: string;
    avatar_url: string | null;
    added_at: string;
    // Teamspace role (owner/member) and the person's ORG role (org_owner/
    // member) — the latter drives the "Workspace owner" badge.
    role: "owner" | "member";
    org_role: string;
    // Time-limited access (null = permanent).
    expires_at: string | null;
  }>
> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("workspace_teamspace_members")
    .select(
      "person_id, added_at, role, expires_at, person:people!workspace_teamspace_members_person_id_fkey(id, name, email, avatar_url, role)",
    )
    .eq("teamspace_id", teamspaceId);
  if (error) {
    console.error("Error fetching teamspace members:", error);
    return [];
  }
  return (data ?? []).map((row) => {
    const person = row.person as unknown as {
      id: string;
      name: string;
      email: string;
      avatar_url: string | null;
      role: string;
    } | null;
    return {
      person_id: row.person_id as string,
      name: person?.name ?? "",
      email: person?.email ?? "",
      avatar_url: person?.avatar_url ?? null,
      added_at: row.added_at as string,
      role: ((row.role as string) ?? "member") as "owner" | "member",
      org_role: person?.role ?? "member",
      expires_at: (row.expires_at as string | null) ?? null,
    };
  });
}

// Org-scoped list of active people for member-picker UIs (e.g. choosing
// members when creating a 'members'-visibility teamspace). Mirrors the
// people query used by the share dialog bootstrap. Excludes the current
// user — the creator is always seeded into the teamspace anyway, so
// showing them in the picker would be redundant.
export async function getWorkspaceOrgPeople(): Promise<
  Array<{
    id: string;
    name: string;
    email: string | null;
    avatar_url: string | null;
    access_expires_at?: string | null;
  }>
> {
  const user = await getCurrentUser();
  if (!user) return [];

  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("people")
    .select("id, name, email, avatar_url, access_expires_at")
    .eq("org_id", user.org_id)
    .eq("is_active", true)
    .neq("id", user.id)
    .order("name");
  if (error) {
    console.error("Error fetching org people:", error);
    return [];
  }
  return (data ?? []).map((p) => ({
    id: p.id as string,
    name: (p.name as string) ?? "",
    email: (p.email as string) ?? null,
    avatar_url: (p.avatar_url as string) ?? null,
    access_expires_at: (p.access_expires_at as string | null) ?? null,
  }));
}

// Add a member to a teamspace by typing their email. Two paths:
//   - email belongs to an ACTIVE person in the same org → add them to the
//     teamspace (same path as addTeamspaceMember) and email "you've been added".
//   - email is unknown → send a sign-in invite. We deliberately do NOT create
//     a people row or any pending-invite record; notion-clone self-onboards the
//     people row when the invitee actually signs in with Google.
//
// Permission mirrors addTeamspaceMember: any authenticated org member may do
// this. We additionally org-scope the lookups so a member of one org can't add
// people to / invite into a teamspace that belongs to another org.
export async function inviteTeamspaceMemberByEmail(
  teamspaceId: string,
  email: string,
): Promise<{
  ok: boolean;
  status: "added" | "invited" | "error";
  message?: string;
}> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, status: "error", message: "Not signed in" };

  const cleanEmail = email.trim().toLowerCase();
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRe.test(cleanEmail)) {
    return {
      ok: false,
      status: "error",
      message: "Please enter a valid email address.",
    };
  }

  const supabase = await createAdminClient();

  // Resolve the teamspace's org and name, and enforce it belongs to the
  // current user's org.
  const { data: teamspace, error: tsErr } = await supabase
    .from("workspace_teamspaces")
    .select("id, name, org_id")
    .eq("id", teamspaceId)
    .maybeSingle();
  if (tsErr || !teamspace) {
    return { ok: false, status: "error", message: "Teamspace not found." };
  }
  if ((teamspace.org_id as string) !== user.org_id) {
    return { ok: false, status: "error", message: "Not allowed." };
  }

  const base =
    process.env.NEXT_PUBLIC_APP_URL || "https://autometa-workspace.vercel.app";
  const workspaceUrl = `${base}/workspace`;
  // Point at /invite (not /login) so an already-signed-in invitee still gets
  // their pending invite consumed — a live session skips the OAuth callback
  // where new sign-ins consume it. /invite redirects to /login when no session.
  const signInUrl = `${base}/invite`;
  const orgName = user.org_name;
  const teamspaceName = teamspace.name as string;

  const { sendEmail } = await import("@/lib/email");

  // Is this email already an active person in the same org?
  const { data: existing } = await supabase
    .from("people")
    .select("id, name, email")
    .eq("org_id", user.org_id)
    .eq("is_active", true)
    .ilike("email", cleanEmail)
    .maybeSingle();

  if (existing) {
    // Reuse the add path: insert into the members junction with authorship.
    const { error: addErr } = await supabase
      .from("workspace_teamspace_members")
      .upsert(
        {
          teamspace_id: teamspaceId,
          person_id: existing.id as string,
          added_by: user.id,
        },
        { onConflict: "teamspace_id,person_id" },
      );
    if (addErr) {
      console.error("Error adding teamspace member by email:", addErr);
      return {
        ok: false,
        status: "error",
        message: "Couldn't add this person to the teamspace.",
      };
    }

    const { revalidatePath, updateTag } = await import("next/cache");
    revalidatePath("/org/[orgSlug]/workspace", "layout");
    updateTag("teamspaces");

    // Best-effort notification — never fail the add if email isn't configured.
    const to = (existing.email as string) || cleanEmail;
    const personName = (existing.name as string) || "there";
    const subject = `You've been added to the "${teamspaceName}" teamspace`;
    const text = `Hi ${personName},

${user.name} added you to the "${teamspaceName}" teamspace in ${orgName} on Autometa Workspace.

Open the workspace: ${workspaceUrl}

— Autometa Workspace`;
    const html = `<!doctype html>
<html>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background:#f5f5f5; padding:24px; margin:0;">
    <div style="max-width:560px; margin:0 auto; background:#ffffff; border-radius:12px; padding:28px; border:1px solid #e5e5e5;">
      <p style="margin:0 0 8px; color:#6b7280; font-size:13px;">Autometa Workspace</p>
      <h1 style="margin:0 0 16px; font-size:20px; color:#111;">You've been added to a teamspace</h1>
      <p style="margin:0 0 20px; color:#333; font-size:15px; line-height:1.5;">
        Hi ${escapeHtmlInvite(personName)},<br/><br/>
        ${escapeHtmlInvite(user.name)} added you to the <strong>${escapeHtmlInvite(teamspaceName)}</strong> teamspace in ${escapeHtmlInvite(orgName)}.
      </p>
      <a href="${workspaceUrl}" style="display:inline-block; background:#111; color:#fff; padding:10px 20px; border-radius:8px; text-decoration:none; font-size:14px; font-weight:500;">Open workspace</a>
      <p style="margin:24px 0 0; color:#9ca3af; font-size:12px;">This is an automated notification from Autometa Workspace.</p>
    </div>
  </body>
</html>`;
    try {
      await sendEmail({ to, subject, text, html });
    } catch (err) {
      console.error("inviteTeamspaceMemberByEmail add-notify failed:", err);
    }

    return { ok: true, status: "added" };
  }

  // Unknown email → record a pending invite, then send a sign-in invite.
  // No people row is created here — that happens when the invitee signs in
  // and ensureSelfServeWorkspace() consumes the pending invite. We org-scope
  // via teamspace.org_id (already confirmed == user.org_id above) and use
  // user.id as invited_by (the current person id in the teamspace's org —
  // mirrors how addTeamspaceMember derives added_by).
  const { error: inviteErr } = await supabase
    .from("workspace_teamspace_invites")
    .insert({
      org_id: teamspace.org_id as string,
      teamspace_id: teamspaceId,
      email: cleanEmail,
      invited_by: user.id,
      status: "pending",
    });
  if (inviteErr) {
    if (inviteErr.code === "42P01") {
      // Table not created yet (migration not applied) — still send the
      // invite email so the flow works; the pending row just won't exist.
      console.warn(
        "inviteTeamspaceMemberByEmail: workspace_teamspace_invites table missing; sending invite without recording pending row.",
      );
    } else if (inviteErr.code === "23505") {
      // Already a pending invite for this (teamspace, email) — harmless.
    } else {
      console.error(
        "inviteTeamspaceMemberByEmail pending-invite insert failed:",
        inviteErr,
      );
    }
  }

  const subject = `${user.name} invited you to ${orgName} on Autometa Workspace`;
  const text = `Hi,

${user.name} has invited you to join ${orgName} on Autometa Workspace.

To accept, sign in with your Google account at the link below. Your account will be created automatically when you sign in.

Sign in: ${signInUrl}

— Autometa Workspace`;
  const html = `<!doctype html>
<html>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background:#f5f5f5; padding:24px; margin:0;">
    <div style="max-width:560px; margin:0 auto; background:#ffffff; border-radius:12px; padding:28px; border:1px solid #e5e5e5;">
      <p style="margin:0 0 8px; color:#6b7280; font-size:13px;">Autometa Workspace</p>
      <h1 style="margin:0 0 16px; font-size:20px; color:#111;">You've been invited</h1>
      <p style="margin:0 0 20px; color:#333; font-size:15px; line-height:1.5;">
        ${escapeHtmlInvite(user.name)} has invited you to join <strong>${escapeHtmlInvite(orgName)}</strong> on Autometa Workspace.<br/><br/>
        Sign in with your Google account to accept — your account is created automatically when you sign in.
      </p>
      <a href="${signInUrl}" style="display:inline-block; background:#111; color:#fff; padding:10px 20px; border-radius:8px; text-decoration:none; font-size:14px; font-weight:500;">Sign in to join</a>
      <p style="margin:24px 0 0; color:#9ca3af; font-size:12px;">This is an automated invitation from Autometa Workspace.</p>
    </div>
  </body>
</html>`;

  const sent = await sendEmail({ to: cleanEmail, subject, text, html });
  if (!sent) {
    return {
      ok: false,
      status: "error",
      message: "Couldn't send the invite email (email is not configured).",
    };
  }
  return { ok: true, status: "invited" };
}

// List the still-pending email invites for a teamspace (so the Manage Members
// dialog can show "invited · pending" rows). Org-scoped: the caller's org must
// own the teamspace. Returns [] if the invites table doesn't exist yet.
export async function getTeamspacePendingInvites(teamspaceId: string): Promise<
  Array<{ id: string; email: string; created_at: string }>
> {
  const user = await getCurrentUser();
  if (!user) return [];

  const supabase = await createAdminClient();

  // Resolve teamspace org and enforce the caller's org matches.
  const { data: teamspace, error: tsErr } = await supabase
    .from("workspace_teamspaces")
    .select("id, org_id")
    .eq("id", teamspaceId)
    .maybeSingle();
  if (tsErr || !teamspace) return [];
  if ((teamspace.org_id as string) !== user.org_id) return [];

  const { data, error } = await supabase
    .from("workspace_teamspace_invites")
    .select("id, email, created_at")
    .eq("teamspace_id", teamspaceId)
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  if (error) {
    // Missing table (migration not applied) → behave as "no pending invites".
    if (error.code !== "42P01") {
      console.error("Error fetching teamspace pending invites:", error);
    }
    return [];
  }
  return (data ?? []).map((row) => ({
    id: row.id as string,
    email: row.email as string,
    created_at: row.created_at as string,
  }));
}

// Cancel (delete) a pending teamspace invite. Org-scoped: we confirm the
// invite's teamspace belongs to the caller's org before deleting.
export async function cancelTeamspaceInvite(
  inviteId: string,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  // Load the invite + its teamspace org to enforce org scope.
  const { data: invite, error: invErr } = await supabase
    .from("workspace_teamspace_invites")
    .select("id, teamspace_id, workspace_teamspaces(org_id)")
    .eq("id", inviteId)
    .maybeSingle();
  if (invErr) {
    if (invErr.code !== "42P01") {
      console.error("Error loading teamspace invite:", invErr);
    }
    return false;
  }
  if (!invite) return false;

  const ts = invite.workspace_teamspaces as unknown as
    | { org_id: string }
    | null;
  if (!ts || ts.org_id !== user.org_id) return false;

  const { error: delErr } = await supabase
    .from("workspace_teamspace_invites")
    .delete()
    .eq("id", inviteId);
  if (delErr) {
    console.error("Error cancelling teamspace invite:", delErr);
    return false;
  }
  return true;
}

// =====================================================================
// Workspace (org-level) invites
//
// The teamspace functions above pin an invitee to one teamspace. These
// invite someone to the WHOLE workspace (org) as a member, not tied to a
// teamspace. They share the workspace_teamspace_invites table with a NULL
// teamspace_id (migration 00004) and the same /invite + consume path; the
// consumer just skips the teamspace-member step for NULL-teamspace rows.
// =====================================================================

// Invite an email to the current user's workspace (org). If the email already
// belongs to an active person in the org we report "already_member"; otherwise
// we record a NULL-teamspace pending invite and send a sign-in email.
export async function inviteWorkspaceMemberByEmail(email: string): Promise<{
  ok: boolean;
  status: "invited" | "already_member" | "error";
  message?: string;
}> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, status: "error", message: "Not signed in" };

  const cleanEmail = email.trim().toLowerCase();
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRe.test(cleanEmail)) {
    return {
      ok: false,
      status: "error",
      message: "Please enter a valid email address.",
    };
  }

  const supabase = await createAdminClient();

  // Already an active member of this org? Nothing to do.
  const { data: existing } = await supabase
    .from("people")
    .select("id")
    .eq("org_id", user.org_id)
    .eq("is_active", true)
    .ilike("email", cleanEmail)
    .maybeSingle();
  if (existing) {
    return {
      ok: true,
      status: "already_member",
      message: "This person is already a member of the workspace.",
    };
  }

  // Record a pending org-level invite (teamspace_id NULL). No people row is
  // created here — consumePendingTeamspaceInvites() does that on first sign-in.
  const { error: inviteErr } = await supabase
    .from("workspace_teamspace_invites")
    .insert({
      org_id: user.org_id,
      teamspace_id: null,
      email: cleanEmail,
      invited_by: user.id,
      status: "pending",
    });
  if (inviteErr) {
    if (inviteErr.code === "42P01") {
      console.warn(
        "inviteWorkspaceMemberByEmail: invites table missing; sending invite without recording pending row.",
      );
    } else if (inviteErr.code === "23505") {
      // Already a pending workspace invite for this email — harmless, re-send.
    } else {
      console.error(
        "inviteWorkspaceMemberByEmail pending-invite insert failed:",
        inviteErr,
      );
    }
  }

  const sent = await sendWorkspaceInviteEmail(
    user.name,
    user.org_name,
    cleanEmail,
  );
  if (!sent) {
    return {
      ok: false,
      status: "error",
      message: "Couldn't send the invite email (email is not configured).",
    };
  }
  return { ok: true, status: "invited" };
}

// Shared "join the workspace" invite email (sign-in link → /invite).
async function sendWorkspaceInviteEmail(
  inviterName: string,
  orgName: string,
  toEmail: string,
): Promise<boolean> {
  const base =
    process.env.NEXT_PUBLIC_APP_URL || "https://autometa-workspace.vercel.app";
  const signInUrl = `${base}/invite`;
  const { sendEmail } = await import("@/lib/email");
  const subject = `${inviterName} invited you to ${orgName} on Autometa Workspace`;
  const text = `Hi,

${inviterName} has invited you to join the ${orgName} workspace on Autometa Workspace.

To accept, sign in with your Google account at the link below. Your account will be created automatically when you sign in.

Sign in: ${signInUrl}

— Autometa Workspace`;
  const html = `<!doctype html>
<html>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background:#f5f5f5; padding:24px; margin:0;">
    <div style="max-width:560px; margin:0 auto; background:#ffffff; border-radius:12px; padding:28px; border:1px solid #e5e5e5;">
      <p style="margin:0 0 8px; color:#6b7280; font-size:13px;">Autometa Workspace</p>
      <h1 style="margin:0 0 16px; font-size:20px; color:#111;">You've been invited to a workspace</h1>
      <p style="margin:0 0 20px; color:#333; font-size:15px; line-height:1.5;">
        ${escapeHtmlInvite(inviterName)} has invited you to join the <strong>${escapeHtmlInvite(orgName)}</strong> workspace on Autometa Workspace.<br/><br/>
        Sign in with your Google account to accept — your account is created automatically when you sign in.
      </p>
      <a href="${signInUrl}" style="display:inline-block; background:#111; color:#fff; padding:10px 20px; border-radius:8px; text-decoration:none; font-size:14px; font-weight:500;">Sign in to join</a>
      <p style="margin:24px 0 0; color:#9ca3af; font-size:12px;">This is an automated invitation from Autometa Workspace.</p>
    </div>
  </body>
</html>`;
  return sendEmail({ to: toEmail, subject, text, html });
}

// List the caller's org teamspaces (for the invite-time access picker).
export async function listOrgTeamspaces(): Promise<
  { id: string; name: string; icon: string | null; visibility: string }[]
> {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("workspace_teamspaces")
    .select("id, name, icon, visibility")
    .eq("org_id", user.org_id)
    .order("position");
  if (error) {
    console.error("listOrgTeamspaces failed:", error);
    return [];
  }
  return (data ?? []).map((t) => ({
    id: t.id as string,
    name: t.name as string,
    icon: (t.icon as string | null) ?? null,
    visibility: (t.visibility as string) ?? "public",
  }));
}

// Bulk workspace invite, with optional teamspace access grants. For each email:
//   • already an active member → add them to the selected teamspaces ("added").
//   • new → a pending org-level invite (NULL teamspace) + one pending invite per
//     selected teamspace; consumePendingTeamspaceInvites() turns those into org
//     membership + teamspace memberships on first sign-in. One email per
//     address. Public teamspaces need no grant (every member sees them).
export async function inviteWorkspaceMembers(
  emails: string[],
  teamspaceIds: string[] = [],
): Promise<{
  ok: boolean;
  invited: number;
  added: number;
  errors: string[];
}> {
  const user = await getCurrentUser();
  if (!user)
    return { ok: false, invited: 0, added: 0, errors: ["Not signed in"] };

  const supabase = await createAdminClient();

  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const clean = Array.from(
    new Set(
      emails.map((e) => e.trim().toLowerCase()).filter((e) => emailRe.test(e)),
    ),
  );
  if (clean.length === 0) {
    return {
      ok: false,
      invited: 0,
      added: 0,
      errors: ["No valid email addresses."],
    };
  }

  // Cross-region DB: latency is dominated by the number of SEQUENTIAL hops, so
  // collapse the old per-email loop (one people lookup + one upsert/insert each)
  // into batched round-trips. Two independent reads run in parallel:
  //   • valid teamspace ids (scoped to the caller's org), and
  //   • every active member of the org (id+email) so we can classify each clean
  //     email as existing-member vs new in JS — case-insensitively, which a
  //     batched `.in()` on a raw email column can't do.
  const [tsResult, peopleResult] = await Promise.all([
    teamspaceIds.length > 0
      ? supabase
          .from("workspace_teamspaces")
          .select("id")
          .eq("org_id", user.org_id)
          .in("id", teamspaceIds)
      : Promise.resolve({ data: [] as { id: string }[] }),
    supabase
      .from("people")
      .select("id, email")
      .eq("org_id", user.org_id)
      .eq("is_active", true),
  ]);

  const validTs = ((tsResult.data ?? []) as { id: string }[]).map((t) => t.id);

  const memberIdByEmail = new Map<string, string>();
  for (const p of (peopleResult.data ?? []) as {
    id: string;
    email: string | null;
  }[]) {
    if (p.email) memberIdByEmail.set(p.email.toLowerCase(), p.id);
  }

  const existing = clean.filter((e) => memberIdByEmail.has(e));
  const fresh = clean.filter((e) => !memberIdByEmail.has(e));

  let invited = 0;
  let added = 0;
  const errors: string[] = [];

  // --- Existing members → grant the selected teamspaces in ONE upsert. ---
  if (existing.length > 0) {
    if (validTs.length > 0) {
      const memberRows = existing.flatMap((email) =>
        validTs.map((tsId) => ({
          teamspace_id: tsId,
          person_id: memberIdByEmail.get(email)!,
          added_by: user.id,
        })),
      );
      await supabase
        .from("workspace_teamspace_members")
        .upsert(memberRows, { onConflict: "teamspace_id,person_id" });

      // One "access granted" notification per member, fired concurrently
      // (best-effort — a notify failure must not fail the invite).
      await Promise.all(
        existing.map((email) =>
          createNotification(
            memberIdByEmail.get(email)!,
            user.org_id,
            "workspace_invite",
            "Teamspace access granted",
            `${user.name} gave you access to ${validTs.length} teamspace${validTs.length > 1 ? "s" : ""} in ${user.org_name}.`,
            "/workspace",
          ).catch((err) =>
            console.error("inviteWorkspaceMembers notify failed:", err),
          ),
        ),
      );
    }
    added = existing.length;
  }

  // --- New people → ONE batched invite insert + one email each. ---
  if (fresh.length > 0) {
    const inviteRows = fresh.flatMap((email) => [
      {
        org_id: user.org_id,
        teamspace_id: null as string | null,
        email,
        invited_by: user.id,
        status: "pending",
      },
      ...validTs.map((tsId) => ({
        org_id: user.org_id,
        teamspace_id: tsId as string | null,
        email,
        invited_by: user.id,
        status: "pending",
      })),
    ]);

    // Single batch insert. A re-invite (already-pending) trips the partial-
    // unique index (23505) and Postgres rolls back the WHOLE statement, so on
    // that one code fall back to per-row inserts that individually swallow the
    // duplicate — preserving the old "re-inviting is a no-op" behaviour while
    // keeping the common (all-new) path at a single round-trip. 42P01 = invites
    // table not provisioned yet → skip silently (emails still go out).
    const { error } = await supabase
      .from("workspace_teamspace_invites")
      .insert(inviteRows);
    if (error && error.code === "23505") {
      // Per-row inserts are independent (each swallows its own dup) — fire them
      // concurrently so a re-invite of N rows is one round-trip, not N.
      const fallback = await Promise.all(
        inviteRows.map((row) =>
          supabase.from("workspace_teamspace_invites").insert(row),
        ),
      );
      for (const { error: rowErr } of fallback) {
        if (rowErr && rowErr.code !== "23505" && rowErr.code !== "42P01") {
          console.error("inviteWorkspaceMembers insert failed:", rowErr);
        }
      }
    } else if (error && error.code !== "42P01") {
      console.error("inviteWorkspaceMembers insert failed:", error);
    }

    // Invite emails hit an external provider, not our cross-region DB — the
    // round-trip win above is the point, so send these sequentially (one per
    // address, as before) rather than racing concurrent dynamic imports.
    for (const email of fresh) {
      const sent = await sendWorkspaceInviteEmail(
        user.name,
        user.org_name,
        email,
      );
      if (sent) invited++;
      else errors.push(`${email}: email not sent (email not configured)`);
    }
  }

  return { ok: invited + added > 0, invited, added, errors };
}

// List the still-pending workspace (org-level) invites for the caller's org —
// the NULL-teamspace rows. Returns [] if the table doesn't exist yet.
export async function getWorkspacePendingInvites(): Promise<
  Array<{ id: string; email: string; created_at: string }>
> {
  const user = await getCurrentUser();
  if (!user) return [];

  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("workspace_teamspace_invites")
    .select("id, email, created_at")
    .eq("org_id", user.org_id)
    .is("teamspace_id", null)
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  if (error) {
    if (error.code !== "42P01") {
      console.error("Error fetching workspace pending invites:", error);
    }
    return [];
  }
  return (data ?? []).map((row) => ({
    id: row.id as string,
    email: row.email as string,
    created_at: row.created_at as string,
  }));
}

// Cancel a pending workspace (org-level) invite. Org-scoped via the invite's
// own org_id column (the teamspace-join scoping in cancelTeamspaceInvite can't
// apply to a NULL-teamspace row).
export async function cancelWorkspaceInvite(inviteId: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();
  const { error } = await supabase
    .from("workspace_teamspace_invites")
    .delete()
    .eq("id", inviteId)
    .eq("org_id", user.org_id)
    .is("teamspace_id", null);
  if (error) {
    if (error.code !== "42P01") {
      console.error("Error cancelling workspace invite:", error);
    }
    return false;
  }
  return true;
}

// Remove a member from the WHOLE workspace (org). Owner-only. Soft-deactivates
// their people row (is_active=false — the codebase's people soft-delete) and
// strips every teamspace membership they hold in this org, so they lose all
// access. getWorkspaceOrgPeople already excludes the caller, so a member can
// never remove themselves through the UI; we re-check org scope server-side.
export async function removeWorkspaceMember(
  personId: string,
): Promise<{ ok: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Not signed in" };
  if (user.role !== "org_owner") {
    return { ok: false, error: "Only org owners can remove members." };
  }
  if (personId === user.id) {
    return { ok: false, error: "You can't remove yourself." };
  }

  const supabase = await createAdminClient();

  // The target lookup (by personId) and the org's teamspace list (by org_id)
  // are independent — fetch them together (one round-trip instead of two). We
  // still validate the target's org before issuing any write below.
  const [targetResult, orgTeamspacesResult] = await Promise.all([
    supabase.from("people").select("id, org_id").eq("id", personId).maybeSingle(),
    supabase.from("workspace_teamspaces").select("id").eq("org_id", user.org_id),
  ]);

  const target = targetResult.data;
  if (!target || (target.org_id as string) !== user.org_id) {
    return { ok: false, error: "Member not found in this workspace." };
  }

  // Drop their teamspace memberships in this org first.
  const tsIds = (orgTeamspacesResult.data ?? []).map((t) => t.id as string);
  if (tsIds.length > 0) {
    await supabase
      .from("workspace_teamspace_members")
      .delete()
      .eq("person_id", personId)
      .in("teamspace_id", tsIds);
  }

  // Soft-delete the org membership.
  const { error } = await supabase
    .from("people")
    .update({ is_active: false })
    .eq("id", personId);
  if (error) {
    console.error("removeWorkspaceMember failed:", error);
    return { ok: false, error: "Couldn't remove the member." };
  }
  return { ok: true };
}

function escapeHtmlInvite(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function updateTeamspace(
  teamspaceId: string,
  updates: {
    name?: string;
    icon?: string | null;
    description?: string | null;
    visibility?: TeamspaceVisibility;
    team_id?: string | null;
  },
): Promise<boolean> {
  // Defensive shape-fix: when visibility flips, the partner field
  // (team_id) must follow. Don't trust the caller to do this.
  const patch: Record<string, unknown> = { ...updates };
  if (updates.visibility !== undefined) {
    if (updates.visibility === "team") {
      // team_id must come along; if missing, reject.
      if (!updates.team_id) {
        console.error("Cannot set teamspace visibility=team without team_id");
        return false;
      }
    } else {
      // public/private must clear team_id (CHECK constraint enforces this).
      patch.team_id = null;
    }
  }

  const supabase = await createAdminClient();
  const { error } = await supabase
    .from("workspace_teamspaces")
    .update(patch)
    .eq("id", teamspaceId);
  if (error) {
    console.error("Error updating teamspace:", error);
    return false;
  }
  const { updateTag } = await import("next/cache");
  updateTag("teamspaces");
  return true;
}

export async function deleteTeamspace(teamspaceId: string): Promise<boolean> {
  const supabase = await createAdminClient();
  // Unlink pages first (set teamspace_id to null)
  await supabase
    .from("workspace_pages")
    .update({ teamspace_id: null })
    .eq("teamspace_id", teamspaceId);

  const { error } = await supabase
    .from("workspace_teamspaces")
    .delete()
    .eq("id", teamspaceId);
  if (error) {
    console.error("Error deleting teamspace:", error);
    return false;
  }
  const { updateTag } = await import("next/cache");
  updateTag("teamspaces");
  updateTag("workspace-tree");
  updateTag("workspace-children");
  updateTag("page-ancestors");
  return true;
}

// ============================================================
// Page Tree (for sidebar)
// ============================================================

// Flat list of all pages + databases in the org, for the Cmd+K
// command palette. Excludes database_row subpages (too noisy for a
// page switcher) and archived pages. Returns the minimal shape
// needed to render a search row and build its href.
export async function getAllWorkspacePagesFlat(orgId: string): Promise<
  {
    id: string;
    title: string;
    icon: string | null;
    page_type: "page" | "database";
    parent_title: string | null;
  }[]
> {
  const supabase = await createAdminClient();

  const { data, error } = await supabase
    .from("workspace_pages")
    .select("id, title, icon, page_type, parent_id")
    .eq("org_id", orgId)
    .eq("is_archived", false)
    .in("page_type", ["page", "database"])
    .order("updated_at", { ascending: false });

  if (error || !data) return [];

  // Single lookup for parent titles — lets the palette show "Projects › Q2"
  // style hints without a per-row round-trip.
  const parentIds = Array.from(
    new Set(
      data
        .map((p) => p.parent_id)
        .filter((id): id is string => typeof id === "string"),
    ),
  );

  const parentTitles = new Map<string, string>();
  if (parentIds.length > 0) {
    const { data: parents } = await supabase
      .from("workspace_pages")
      .select("id, title")
      .in("id", parentIds);
    for (const p of parents || []) {
      parentTitles.set(p.id as string, (p.title as string) || "Untitled");
    }
  }

  return data.map((p) => ({
    id: p.id as string,
    title: (p.title as string) || "Untitled",
    icon: (p.icon as string | null) ?? null,
    page_type: p.page_type as "page" | "database",
    parent_title: p.parent_id ? (parentTitles.get(p.parent_id) ?? null) : null,
  }));
}

export async function getWorkspaceTree(
  orgId: string,
): Promise<WorkspacePage[]> {
  const supabase = await createAdminClient();

  // Only fetch top-level pages (no parent) for sidebar performance
  // NOTE: `content` JSONB intentionally omitted — sidebar doesn't need it
  const { data, error } = await supabase
    .from("workspace_pages")
    .select(
      "id, org_id, title, icon, parent_id, teamspace_id, page_type, position, is_archived, created_at, updated_at, cover_url, created_by",
    )
    .eq("org_id", orgId)
    .eq("is_archived", false)
    .is("parent_id", null)
    .in("page_type", ["page", "database"])
    .order("position");

  if (error) {
    console.error("Error fetching workspace tree:", error);
    return [];
  }

  return (data || []) as WorkspacePage[];
}

// Teamspace + top-level-pages tree used by the header breadcrumb's
// workspace-root dropdown. Returns teamspaces each with their immediate
// top-level pages plus a synthetic "Private" bucket for pages that have
// no teamspace. One query each — caller already has an authenticated
// org_id so no cookie roundtrip.
export interface TeamspaceNavNode {
  id: string | null; // null = private/uncategorized
  name: string;
  icon: string | null;
  pages: {
    id: string;
    title: string;
    page_type: string;
    icon: string | null;
  }[];
}

export async function getWorkspaceNavTree(
  orgId: string,
): Promise<TeamspaceNavNode[]> {
  const supabase = await createAdminClient();

  const [teamspacesResult, pagesResult] = await Promise.all([
    supabase
      .from("workspace_teamspaces")
      .select("id, name, icon, position")
      .eq("org_id", orgId)
      .order("position"),
    supabase
      .from("workspace_pages")
      .select("id, title, icon, page_type, teamspace_id, position")
      .eq("org_id", orgId)
      .eq("is_archived", false)
      .is("parent_id", null)
      .in("page_type", ["page", "database"])
      .order("position"),
  ]);

  const pagesByTeamspace = new Map<
    string | null,
    { id: string; title: string; page_type: string; icon: string | null }[]
  >();
  for (const p of pagesResult.data || []) {
    const key = (p.teamspace_id as string | null) ?? null;
    const bucket = pagesByTeamspace.get(key) ?? [];
    bucket.push({
      id: p.id as string,
      title: (p.title as string) ?? "Untitled",
      page_type: p.page_type as string,
      icon: (p.icon as string | null) ?? null,
    });
    pagesByTeamspace.set(key, bucket);
  }

  const nodes: TeamspaceNavNode[] = (teamspacesResult.data || []).map((t) => ({
    id: t.id as string,
    name: (t.name as string) ?? "Teamspace",
    icon: (t.icon as string | null) ?? null,
    pages: pagesByTeamspace.get(t.id as string) ?? [],
  }));

  // Private bucket last. Only surface it when there's something to show;
  // an empty "Private" row in the dropdown is just noise.
  const privatePages = pagesByTeamspace.get(null) ?? [];
  if (privatePages.length > 0) {
    nodes.push({
      id: null,
      name: "Private",
      icon: null,
      pages: privatePages,
    });
  }

  return nodes;
}

/**
 * Lazy-load children of a workspace page (for sidebar expand).
 */
export async function getWorkspaceChildren(
  parentId: string,
): Promise<WorkspacePage[]> {
  const supabase = await createAdminClient();

  // NOTE: `content` JSONB intentionally omitted — sidebar doesn't need it
  const { data, error } = await supabase
    .from("workspace_pages")
    .select(
      "id, org_id, title, icon, parent_id, teamspace_id, page_type, position, is_archived, created_at, updated_at, cover_url, created_by",
    )
    .eq("parent_id", parentId)
    .eq("is_archived", false)
    .in("page_type", ["page", "database"])
    .order("position");

  if (error) {
    console.error("Error fetching children:", error);
    return [];
  }

  return (data || []) as WorkspacePage[];
}

// ============================================================
// Single Page
// ============================================================

// Resolves the governing teamspace for a page (including ancestors)
// and checks whether the supplied user has access. Returns true if:
//   - the page lives in the creator's Private section (no teamspace
//     anywhere up the chain) and the user is that creator, or
//   - the resolved teamspace is public, or
//   - the user is org_owner, or
//   - the user is a member of the linked OKR team (visibility=team), or
//   - the user is the teamspace creator (visibility=private).
//
// Walks up to 16 levels of parents to find a teamspace_id; deeper
// trees fall through and are treated as accessible (defensive).
//
// User is passed in (rather than refetched here) to avoid a second
// cookie-bound auth call inside the same request — Next.js 16
// Turbopack can panic on overlapping async cookie reads.
// Ancestor chain shape shared by the ACL helpers below. Comes from
// get_page_ancestors (1 recursive SQL roundtrip) so both helpers can
// resolve teamspace + permission decisions without walking the parent
// chain themselves. Each entry covers one ancestor (depth 0 = the
// page itself, increasing toward the root).
export interface PageChainEntry {
  id: string;
  parent_id: string | null;
  teamspace_id: string | null;
  created_by: string | null;
}

async function canAccessTeamspaceForPage(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  chain: PageChainEntry[],
  user: { id: string; role: string; team_ids?: string[] },
): Promise<boolean> {
  if (user.role === "org_owner") return true;
  if (chain.length === 0) return true; // defensive

  // First ancestor (closest to leaf) carrying a teamspace_id governs
  // access. Walking the supplied chain replaces the previous N+1
  // workspace_pages SELECTs — chain is already loaded.
  let teamspaceId: string | null = null;
  let rootCreatedBy: string | null = chain[0].created_by;
  for (const entry of chain) {
    rootCreatedBy = entry.created_by ?? rootCreatedBy;
    if (entry.teamspace_id) {
      teamspaceId = entry.teamspace_id;
      break;
    }
  }

  // No teamspace anywhere up the chain → the page lives in the
  // creator's Private section. Only the root creator (and org_owners,
  // handled above) can see it. Before this, NULL-teamspace pages
  // returned true and leaked across the org via the sidebar.
  if (!teamspaceId) return rootCreatedBy === user.id;

  const { data: ts } = await supabase
    .from("workspace_teamspaces")
    .select("visibility, team_id, created_by")
    .eq("id", teamspaceId)
    .single();
  if (!ts) return true; // unresolved — fail open to match prior behaviour

  if (ts.visibility === "public") return true;
  if (ts.visibility === "private") return ts.created_by === user.id;
  if (ts.visibility === "team") {
    const teamIds = new Set(user.team_ids ?? []);
    return !!ts.team_id && teamIds.has(ts.team_id as string);
  }
  if (ts.visibility === "members") {
    // Per-person assignment via the junction table (00092). One indexed
    // lookup; primary-key hit so the cost is negligible even if every
    // page load hits this branch.
    const { data: m } = await supabase
      .from("workspace_teamspace_members")
      .select("person_id")
      .eq("teamspace_id", teamspaceId)
      .eq("person_id", user.id)
      .maybeSingle();
    return !!m;
  }
  return false;
}

export type ViewerAccess = "admin" | "edit" | "comment" | "read";

// Page-level permission check via page_permissions table. Notion-style:
// explicit grants on a page (or any ancestor) extend access beyond the
// teamspace ACL; an explicit `none` revoke on the page itself or any
// ancestor denies it. Closest-to-leaf decision wins, so a child page
// can revoke an ancestor grant or vice versa.
//
// Takes a pre-computed ancestor chain so callers can share the single
// get_page_ancestors RPC roundtrip across both ACL checks instead of
// walking the parent chain twice. Returns:
//   { kind: "granted", access } — explicit grant; access is the highest matching level
//   { kind: "revoked" }         — explicit none on this page/ancestor; deny outright
//   { kind: "none" }            — no rows match; defer to teamspace ACL
async function getPagePermissionDecision(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  chain: PageChainEntry[],
  user: { id: string; team_ids?: string[] },
): Promise<
  | { kind: "granted"; access: ViewerAccess }
  | { kind: "revoked" }
  | { kind: "none" }
> {
  if (chain.length === 0) return { kind: "none" };
  const teamIds = user.team_ids ?? [];
  const chainIds = chain.map((c) => c.id);

  const { data: rows } = await supabase
    .from("page_permissions")
    .select("page_id, principal_type, principal_id, access, expires_at")
    .in("page_id", chainIds);
  if (!rows || rows.length === 0) return { kind: "none" };

  // Closest-to-leaf decision wins. A revoke at depth 0 stops everything;
  // otherwise pick the highest access across all matches.
  const ACCESS_RANK: Record<ViewerAccess, number> = {
    read: 0,
    comment: 1,
    edit: 2,
    admin: 3,
  };
  const now = Date.now();
  let best: ViewerAccess | null = null;
  for (const pid of chainIds) {
    let pageRevoked = false;
    let pageBest: ViewerAccess | null = null;
    for (const r of rows as Array<{
      page_id: string;
      principal_type: string;
      principal_id: string | null;
      access: string;
      expires_at: string | null;
    }>) {
      if (r.page_id !== pid) continue;
      if (r.expires_at && new Date(r.expires_at).getTime() < now) continue;
      const matches =
        (r.principal_type === "user" && r.principal_id === user.id) ||
        (r.principal_type === "team" &&
          !!r.principal_id &&
          teamIds.includes(r.principal_id)) ||
        r.principal_type === "public";
      if (!matches) continue;
      if (r.access === "none") {
        pageRevoked = true;
        continue;
      }
      const lvl = r.access as ViewerAccess;
      if (pageBest === null || ACCESS_RANK[lvl] > ACCESS_RANK[pageBest]) {
        pageBest = lvl;
      }
    }
    // Per-level resolution: a same-level revoke beats a same-level grant
    // (Notion: revoking on this page overrides an explicit grant on the
    // same page). If granted here, that grant beats any ancestor grant.
    if (pageRevoked) return { kind: "revoked" };
    if (pageBest !== null) {
      best = pageBest;
      break;
    }
  }
  if (best === null) return { kind: "none" };
  return { kind: "granted", access: best };
}

// Server-side access resolver for mutating server actions. Replays the
// same logic getWorkspacePage attaches as viewer_access but without
// the full page-body fetch — cheap enough (2-3 queries) to call on
// every cell edit / title rename / content save. Returns "none" when
// the caller cannot view the page at all, otherwise the highest
// matching access level.
export async function getViewerAccessForPage(
  pageId: string,
  user: { id: string; role: string; team_ids?: string[]; org_id: string },
): Promise<ViewerAccess | "none"> {
  if (user.role === "org_owner") return "admin";
  const supabase = await createAdminClient();

  const { data: chainRows } = await supabase.rpc("get_page_ancestors", {
    p_page_id: pageId,
    p_org_id: user.org_id,
  });
  const chain: PageChainEntry[] = (
    (chainRows as Array<{
      id: string;
      parent_id: string | null;
      teamspace_id: string | null;
      created_by?: string | null;
    }> | null) ?? []
  ).map((r) => ({
    id: r.id,
    parent_id: r.parent_id,
    teamspace_id: r.teamspace_id,
    created_by: r.created_by ?? null,
  }));
  if (chain.length === 0) return "none";

  const decision = await getPagePermissionDecision(supabase, chain, {
    id: user.id,
    team_ids: user.team_ids,
  });
  if (decision.kind === "revoked") return "none";
  if (decision.kind === "granted") return decision.access;

  const canTeamspace = await canAccessTeamspaceForPage(supabase, chain, {
    id: user.id,
    role: user.role,
    team_ids: user.team_ids,
  });
  return canTeamspace ? "edit" : "none";
}

// Convenience for mutating actions: returns true iff the user can edit
// (admin/edit) AND the page itself isn't locked. Read/comment/none and
// locked pages all return false. The lock check and the access resolution
// are independent, so they run in parallel (one cross-region round-trip
// instead of two) — the common unlocked path is the hot one. Worst case we
// resolve access for a locked page we then reject; cheap vs. a serial hop.
export async function canEditWorkspacePage(
  pageId: string,
  user: { id: string; role: string; team_ids?: string[]; org_id: string },
): Promise<boolean> {
  const supabase = await createAdminClient();
  const [lockResult, access] = await Promise.all([
    supabase
      .from("workspace_pages")
      .select("is_locked")
      .eq("id", pageId)
      .maybeSingle(),
    getViewerAccessForPage(pageId, user),
  ]);
  if (lockResult.data?.is_locked) return false;
  return access === "admin" || access === "edit";
}

/**
 * Update a workspace_page's `position` field. Used by drag-reorder
 * in the table view (rows) and the sidebar tree (subpages). Caller
 * passes the new fractional position computed from neighbours.
 *
 * Fractional indexing: insert at (prevPos + nextPos) / 2; insert at
 * head = nextPos - 1; insert at tail = prevPos + 1. Eventually the
 * fractions get too small and a periodic re-normalisation runs (TODO
 * — for now a 1e-12 floor is fine for ~40 reorders before precision
 * suffers).
 */
export async function updatePagePosition(
  pageId: string,
  newPosition: number,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;
  if (!(await canEditWorkspacePage(pageId, user))) return false;
  if (!Number.isFinite(newPosition)) return false;

  const supabase = await createAdminClient();
  const { error } = await supabase
    .from("workspace_pages")
    .update({ position: newPosition })
    .eq("id", pageId);
  if (error) {
    console.error("[updatePagePosition] failed", error);
    return false;
  }
  // Cheap revalidation — the parent's children list is what consumes
  // the new ordering. Whole-page refresh would over-revalidate.
  const { revalidatePath } = await import("next/cache");
  revalidatePath(`/org/[orgSlug]/workspace/${pageId}`, "page");
  return true;
}

/**
 * Persist a new sibling order from the sidebar's drag-to-reorder. `orderedIds`
 * is the full set of siblings in their new top-to-bottom order; each gets an
 * evenly-spaced position so later single inserts still have room. All ids must
 * be editable by the caller and live in the caller's org.
 */
export async function reorderWorkspacePages(
  orderedIds: string[],
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;
  if (orderedIds.length === 0) return true;

  // Every sibling must be editable by the user.
  const editable = await Promise.all(
    orderedIds.map((id) => canEditWorkspacePage(id, user)),
  );
  if (editable.some((ok) => !ok)) return false;

  const supabase = await createAdminClient();
  const results = await Promise.all(
    orderedIds.map((id, i) =>
      supabase
        .from("workspace_pages")
        .update({ position: (i + 1) * 1000 })
        .eq("id", id)
        .eq("org_id", user.org_id),
    ),
  );
  if (results.some((r) => r.error)) {
    console.error("[reorderWorkspacePages] update failed");
    return false;
  }

  const { updateTag } = await import("next/cache");
  updateTag("workspace-tree");
  updateTag("workspace-children");
  return true;
}

/**
 * Toggle the lock flag on a page. Requires admin/edit access on the
 * page (a locked page can be unlocked by anyone who could edit it
 * before the lock — Notion uses the same model). Org_owners always
 * pass via getViewerAccessForPage's org_owner short-circuit.
 */
export async function setPageLock(
  pageId: string,
  locked: boolean,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;
  // Skip canEditWorkspacePage here because it now rejects writes on
  // locked pages — we'd never be able to unlock. Use the raw access
  // resolver instead.
  const access = await getViewerAccessForPage(pageId, user);
  if (access !== "admin" && access !== "edit") return false;
  const supabase = await createAdminClient();
  const { error } = await supabase
    .from("workspace_pages")
    .update({ is_locked: locked })
    .eq("id", pageId);
  if (error) {
    console.error("[setPageLock] failed", error);
    return false;
  }
  const { revalidatePath } = await import("next/cache");
  revalidatePath(`/org/[orgSlug]/workspace/${pageId}`, "page");
  return true;
}

/**
 * Notion-style "Customize page" preferences. All keys optional — server
 * shallow-merges the partial onto the existing jsonb so callers only send
 * the toggle they're changing.
 */
export interface PageCustomize {
  hide_backlinks?: boolean;
  hide_comments?: boolean;
  page_width?: "default" | "wide";
  small_text?: boolean;
}

export async function updatePageCustomize(
  pageId: string,
  partial: PageCustomize,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;
  const access = await getViewerAccessForPage(pageId, user);
  if (access !== "admin" && access !== "edit") return false;

  const supabase = await createAdminClient();
  const { data: existing } = await supabase
    .from("workspace_pages")
    .select("customize")
    .eq("id", pageId)
    .maybeSingle();
  const current = ((existing as { customize: PageCustomize } | null)
    ?.customize ?? {}) as PageCustomize;
  const next: PageCustomize = { ...current, ...partial };

  const { error } = await supabase
    .from("workspace_pages")
    .update({ customize: next })
    .eq("id", pageId);
  if (error) {
    console.error("[updatePageCustomize] failed", error);
    return false;
  }
  const { revalidatePath } = await import("next/cache");
  revalidatePath(`/org/[orgSlug]/workspace/${pageId}`, "page");
  return true;
}

/**
 * Update a database_rows row's position. Drag-reorder in the table view
 * uses fractional indexing — caller computes (prev.position + next.position)
 * / 2 and passes the result. The DB column is numeric so we don't run out
 * of precision on a few hundred consecutive drops; if the gap collapses
 * to zero, the caller can re-space the whole list (or we can move to a
 * dedicated rebalance routine in a future migration).
 */
export async function updateDatabaseRowPosition(
  rowId: string,
  newPosition: number,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;
  const supabase = await createAdminClient();
  // Look up the row's database + org so we can revalidate the right
  // page and so a viewer with no access can't shuffle rows in a
  // database they shouldn't see.
  const { data: rowMeta } = await supabase
    .from("database_rows")
    .select("database_id, org_id")
    .eq("id", rowId)
    .maybeSingle();
  if (!rowMeta) return false;
  const meta = rowMeta as { database_id: string; org_id: string };
  if (meta.org_id !== user.org_id) return false;
  const access = await getViewerAccessForPage(meta.database_id, user);
  if (access !== "admin" && access !== "edit") return false;

  const { error } = await supabase
    .from("database_rows")
    .update({ position: newPosition })
    .eq("id", rowId);
  if (error) {
    console.error("[updateDatabaseRowPosition] failed", error);
    return false;
  }
  const { revalidatePath } = await import("next/cache");
  revalidatePath(`/org/[orgSlug]/workspace/${meta.database_id}`, "page");
  return true;
}

// Lightweight existence + restriction probe for the access-denied UX. When
// getWorkspacePage() returns null we can't tell "no such page" (→ 404) from
// "the page exists but you're not allowed to open it" (→ friendly
// access-denied). This answers that without re-running the full ACL: it just
// checks whether the row exists in the org and whether it's an orphan (no
// teamspace AND no parent → the canonical stray, openable only by its owner).
// Admin-scoped to orgId, which the caller already resolved for this viewer, so
// it never reveals a row outside the viewer's own org.
export async function workspacePageExists(
  pageId: string,
  orgId: string,
): Promise<{ exists: boolean; isOrphan: boolean }> {
  try {
    const supabase = await createAdminClient();
    const { data } = await supabase
      .from("workspace_pages")
      .select("id, teamspace_id, parent_id")
      .eq("id", pageId)
      .eq("org_id", orgId)
      .maybeSingle();
    if (!data) return { exists: false, isOrphan: false };
    return {
      exists: true,
      isOrphan: !data.teamspace_id && !data.parent_id,
    };
  } catch (err) {
    console.error("[workspacePageExists] failed:", err);
    return { exists: false, isOrphan: false };
  }
}

export async function getWorkspacePage(
  pageId: string,
  orgId?: string,
  opts?: { retry?: boolean },
): Promise<WorkspacePage | null> {
  // When the caller supplies an orgId (e.g. from the URL's org slug), verify
  // that the authenticated user has a person record in that org. This lets
  // callers bypass the cookie-based "selected org" path and use the URL as
  // the source of truth for cross-org navigation.
  let resolvedUser: Awaited<ReturnType<typeof getCurrentUser>>;
  let targetOrgId: string;
  if (orgId) {
    resolvedUser = await getCurrentUserForOrg(orgId);
    if (!resolvedUser) return null;
    targetOrgId = orgId;
  } else {
    resolvedUser = await getCurrentUser();
    if (!resolvedUser) return null;
    targetOrgId = resolvedUser.org_id;
  }

  const supabase = await createAdminClient();

  // Optimistic-create flow: the UI navigates to /workspace/<newId> the same
  // tick the user clicks "+ New", and fires createDatabaseRow / createPage
  // in the background. The page route can land before the insert resolves,
  // and Supabase reports PGRST116 ("no rows") — we'd 404 on a row that's
  // about to exist. Retry only on PGRST116; auth/RLS errors fall through
  // immediately. Local dev server actions (createPage) can take 6-10s on
  // a cold compile + cache revalidation; observed real 404s on first navigate
  // that resolved on a second visit. Budget widened to ~13s so the in-flight
  // insert always lands before we give up.
  let data: Record<string, unknown> | null = null;
  let lastError: { code?: string; message?: string } | null = null;
  let attemptCount = 0;
  // Production: insert typically lands in 300-500ms — tight schedule
  // finds the row by the second hop. Local dev needs the wider budget
  // because the createPage server action can take 6-10s on a cold
  // route compile. Cuts production worst-case from ~13s to ~3s and
  // typical from ~300-700ms to ~100-200ms.
  // retry:false → single attempt. The page-mention background revalidation
  // passes this: by then any in-flight createPage has been awaited, so the
  // row either exists (resolves on the one hop) or it's a genuine orphan
  // (a stale Liveblocks/Yjs re-injection of a page that was never created /
  // already deleted). Retrying an orphan ran the full ~16s schedule on
  // EVERY parent re-render — the measured storm. Only the page-route load
  // (covering the optimistic create-navigate race) keeps the full schedule.
  const retrySchedule =
    opts?.retry === false
      ? [0]
      : process.env.NODE_ENV === "production"
        ? [0, 100, 200, 400, 800, 1500]
        : [0, 200, 500, 1000, 2000, 3000, 3000, 3000];
  for (const wait of retrySchedule) {
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    attemptCount++;
    const result = await supabase
      .from("workspace_pages")
      .select("*")
      .eq("id", pageId)
      .eq("org_id", targetOrgId)
      .single();
    if (result.data) {
      data = result.data as Record<string, unknown>;
      lastError = null;
      console.log(
        `[getWorkspacePage] FOUND ${pageId} on attempt ${attemptCount}`,
      );
      break;
    }
    lastError = result.error;
    // Only PGRST116 ("no rows") is retryable — auth/RLS/conn errors fall
    // through immediately. Logging every non-retryable error so we can see
    // what's actually breaking when the retry exits early.
    if (result.error?.code !== "PGRST116") {
      console.error(
        `[getWorkspacePage] NON-RETRYABLE error on ${pageId} attempt ${attemptCount}:`,
        result.error,
      );
      break;
    }
  }

  if (lastError || !data) {
    console.error(
      `[getWorkspacePage] GIVING UP on ${pageId} after ${attemptCount} attempt(s). targetOrgId=${targetOrgId} lastError=${JSON.stringify(lastError)}`,
    );
    return null;
  }

  // Access enforcement is layered: page-level grants in page_permissions
  // override the teamspace ACL (Notion-style share). Order:
  //   1. Org_owners short-circuit inside the helpers — always allow.
  //   2. Explicit "none" on this page (or any ancestor) → deny outright.
  //   3. Explicit grant on this page (or any ancestor) → allow.
  //   4. Otherwise fall back to the teamspace ACL.
  //
  // Both helpers are wrapped in try/catch so an unexpected throw
  // doesn't 500 the whole page — we fail open (treat as accessible)
  // and log.
  // viewer_access is attached to the returned page so client UI can
  // gate edit affordances (BlockNote editable, comment composer,
  // database cell editing) without re-running ACL on the client. Org
  // owners always get admin.
  let viewerAccess: ViewerAccess = "admin";
  try {
    if (resolvedUser.role !== "org_owner") {
      // Fetch the ancestor chain ONCE via the recursive RPC and share
      // it across both ACL helpers. Without this, each helper walked
      // up to 16 levels independently (~32 sequential queries per
      // page load). With it: 1 RPC + 1 page_permissions IN-query +
      // 1 teamspace lookup = 3 queries worst case.
      const { data: chainRows } = await supabase.rpc("get_page_ancestors", {
        p_page_id: pageId,
        p_org_id: targetOrgId,
      });
      const chain: PageChainEntry[] = (
        (chainRows as Array<{
          id: string;
          parent_id: string | null;
          teamspace_id: string | null;
          created_by?: string | null;
        }> | null) ?? []
      ).map((r) => ({
        id: r.id,
        parent_id: r.parent_id,
        teamspace_id: r.teamspace_id,
        created_by: r.created_by ?? null,
      }));
      // Defensive fallback: if the RPC returned nothing (e.g. cross-org
      // pageId), build a single-entry chain from the fetched page so
      // the helpers still get well-formed input.
      const effectiveChain: PageChainEntry[] =
        chain.length > 0
          ? chain
          : [
              {
                id: (data.id as string) ?? pageId,
                parent_id: (data.parent_id as string | null) ?? null,
                teamspace_id: (data.teamspace_id as string | null) ?? null,
                created_by: (data.created_by as string | null) ?? null,
              },
            ];

      const pageDecision = await getPagePermissionDecision(
        supabase,
        effectiveChain,
        resolvedUser,
      );
      if (pageDecision.kind === "revoked") return null;
      if (pageDecision.kind === "granted") {
        viewerAccess = pageDecision.access;
      } else {
        if (
          !(await canAccessTeamspaceForPage(
            supabase,
            effectiveChain,
            resolvedUser,
          ))
        ) {
          return null;
        }
        // Teamspace-only access defaults to edit. Read/comment caps
        // only apply when an explicit page_permissions row sets them.
        viewerAccess = "edit";
      }
    }
  } catch (err) {
    console.error("[getWorkspacePage] ACL check failed:", err);
  }
  // Attach to the page payload so client components can branch on it.
  (data as Record<string, unknown>).viewer_access = viewerAccess;

  // Phase 4a read-switch: when WORKSPACE_READ_PAGE_BLOCKS is enabled,
  // replace content + content_after on the returned object with
  // reconstructions from workspace_blocks (one row per block,
  // partitioned by lane). The mirror is kept in sync by Phase 3
  // dual-write (updatePageContent + updatePageContentAfter), so the
  // result is byte-equivalent for any page whose blocks have been
  // resaved since the lane column landed. Falls back to the legacy
  // JSONB on any error or when the mirror is empty for the page
  // (defensive: the JSONB save always runs first).
  const usePageBlocks = await isFlagEnabled("WORKSPACE_READ_PAGE_BLOCKS");
  if (usePageBlocks) {
    const isRow = data.page_type === "database_row";
    try {
      const out = await trackMigrationCall(
        "WORKSPACE_READ_PAGE_BLOCKS",
        true,
        "getWorkspacePage",
        async () => {
          const [main, after] = await Promise.all([
            loadPageContentFromBlocks(supabase, pageId, "main", isRow),
            isRow
              ? Promise.resolve([])
              : loadPageContentFromBlocks(supabase, pageId, "after", false),
          ]);
          const merged = { ...data } as Record<string, unknown>;
          // Override the legacy content only when the rebuilt blocks
          // actually carry inline text. A known dual-write defect (149 of
          // 316 pages as of 2026-05-07) left workspace_blocks rows with
          // correct type metadata but empty `content: []` arrays — reading
          // those back rendered an empty editor even though the full text
          // sat in the legacy JSONB. When the rebuild is degenerate we
          // fall back to legacy `data.content`, but convert it from the
          // simple `{type, text}` shape into a proper BlockNote tree
          // first so the editor can actually render it.
          if (main.length > 0 && hasAnyInlineContent(main)) {
            merged.content = main;
          } else if (
            Array.isArray(data.content) &&
            (data.content as unknown[]).length > 0
          ) {
            merged.content = legacyContentToBlockNote(data.content);
          }
          if (!isRow && after.length > 0 && hasAnyInlineContent(after)) {
            merged.content_after = after;
          } else if (
            !isRow &&
            Array.isArray(data.content_after) &&
            (data.content_after as unknown[]).length > 0
          ) {
            merged.content_after = legacyContentToBlockNote(data.content_after);
          }
          return merged;
        },
        { orgId: targetOrgId },
      );
      return out as unknown as WorkspacePage;
    } catch (err) {
      console.error("[Phase 4a] block read failed, falling back:", err);
      return {
        ...(data as Record<string, unknown>),
        _blockReadFallback: true,
      } as unknown as WorkspacePage;
    }
  }

  return data as unknown as WorkspacePage;
}

// ============================================================
// Ancestor chain (breadcrumbs, teamspace resolution)
// ============================================================

export interface PageAncestor {
  id: string;
  title: string;
  icon: string | null;
  parent_id: string | null;
  teamspace_id: string | null;
  // Added 2026-05-16 so the ACL helpers can resolve Private-tree
  // access from the same RPC result that breadcrumbs use. Older
  // callers that destructure only the previous fields stay working.
  created_by: string | null;
  depth: number;
}

/**
 * Returns the full ancestor chain for a page in a single recursive SQL query,
 * ordered root-first (depth DESC). Replaces the N+1 while-loop pattern.
 * Result includes the page itself (depth 0) and every ancestor up to root.
 */
export async function getPageAncestors(
  pageId: string,
  orgId: string,
): Promise<PageAncestor[]> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase.rpc("get_page_ancestors", {
    p_page_id: pageId,
    p_org_id: orgId,
  });
  if (error) {
    console.error("Error fetching page ancestors:", error);
    return [];
  }
  return (data || []) as PageAncestor[];
}

/**
 * Client-callable breadcrumb fetcher. The orgId is resolved from the page row
 * itself so client blocks (breadcrumb block) don't need org context. ACL is
 * still enforced — page must belong to an org the current user can access.
 */
export async function getPageAncestorsForCurrentUser(
  pageId: string,
): Promise<PageAncestor[]> {
  const supabase = await createAdminClient();
  const { data: pageRow } = await supabase
    .from("workspace_pages")
    .select("org_id")
    .eq("id", pageId)
    .maybeSingle();
  if (!pageRow) return [];
  const orgId = (pageRow as { org_id: string }).org_id;
  // The per-org access check and the ancestor chain both key off orgId but not
  // each other — run them together so the breadcrumb (every page load) pays one
  // round-trip here instead of two. We still gate on getCurrentUserForOrg (the
  // per-org person lookup — NOT getCurrentUser, which would resolve a multi-org
  // user's default org and wrongly deny breadcrumbs on other orgs they belong
  // to); the ancestors are simply discarded when access fails.
  const [user, ancestors] = await Promise.all([
    getCurrentUserForOrg(orgId),
    getPageAncestors(pageId, orgId),
  ]);
  if (!user) return [];
  return ancestors;
}

// ============================================================
// Row Subpages (Script, Resources, Research etc.)
// ============================================================

export async function getRowSubpages(rowId: string): Promise<WorkspacePage[]> {
  const supabase = await createAdminClient();

  // List view only — skip content/content_after/threads_yjs_state. Those
  // columns are MB-scale on collaborative pages and never rendered here.
  const { data, error } = await supabase
    .from("workspace_pages")
    .select(
      "id, org_id, title, icon, cover_url, parent_id, teamspace_id, page_type, position, is_archived, created_at, updated_at, created_by, last_edited_by",
    )
    .eq("parent_id", rowId)
    .eq("page_type", "page")
    .eq("is_archived", false)
    .order("position");

  if (error) {
    console.error("Error fetching row subpages:", error);
    return [];
  }

  return (data || []) as WorkspacePage[];
}

// ============================================================
// Row Property Values
// ============================================================

export async function getRowValues(
  rowId: string,
): Promise<Record<string, unknown>> {
  const supabase = await createAdminClient();

  const { data, error } = await supabase
    .from("database_rows")
    .select("properties")
    .eq("id", rowId)
    .maybeSingle();

  if (error) {
    console.error("Error fetching row values:", error);
    return {};
  }

  return (data?.properties as Record<string, unknown>) ?? {};
}

// ============================================================
// Database Properties
// ============================================================

export async function getDatabaseProperties(
  databaseId: string,
): Promise<DatabaseProperty[]> {
  const supabase = await createAdminClient();
  const workspaceDatabaseId = await resolveWorkspaceDatabaseId(
    supabase,
    databaseId,
  );
  if (!workspaceDatabaseId) return [];

  const { data, error } = await supabase
    .from("database_properties")
    .select("*")
    .eq("workspace_database_id", workspaceDatabaseId)
    .order("position");

  if (error) {
    console.error("Error fetching database properties:", error);
    return [];
  }

  return (data || []) as DatabaseProperty[];
}

// ============================================================
// Database Rows
// ============================================================

// Cached impl shared by both the server-component path (page.tsx) and
// the client-component path (database-embed-block dispatching this as
// a server action). Wraps the inner fetch+rollup work in unstable_cache
// keyed by databaseId.
//
// 30 s TTL is the safety net for missed invalidations; the hot path is
// tag-driven — every row mutation (create / update / delete / value
// patch) calls updateTag("db-rows"), which short-circuits the cache
// before the next read.
//
// Coarse "db-rows" tag invalidates every database in the org on any
// row change. Cheap to wire and impossible to silently miss; the
// alternative is a per-database tag which would require resolving the
// databaseId at every mutation site (updateRowValue only knows the
// rowId, so it'd need an extra lookup just to bust the right tag).
const cachedGetDatabaseRows = unstable_cache(
  async (databaseId: string) => {
    const supabase = await createAdminClient();
    const useDatabaseRows = await isFlagEnabled("WORKSPACE_READ_DATABASE_ROWS");
    return trackMigrationCall(
      "WORKSPACE_READ_DATABASE_ROWS",
      useDatabaseRows,
      "getDatabaseRows",
      () => getDatabaseRowsImpl(databaseId, supabase, useDatabaseRows),
    );
  },
  ["db-rows"],
  { revalidate: 30, tags: ["db-rows"] },
);

export async function getDatabaseRows(databaseId: string): Promise<{
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
}> {
  // Phase 4b read-switch: when WORKSPACE_READ_DATABASE_ROWS is
  // enabled, serve database rows from the unified database_rows mirror
  // instead of workspace_pages + database_row_values. The mirror is
  // kept in sync by Phase 3 dual-write (createDatabaseRow +
  // updateRowValue) plus the 00073 backfill, so reads are equivalent.
  // Win is one query (with properties pre-aggregated as JSONB) instead
  // of three plus JS join.
  return cachedGetDatabaseRows(databaseId);
}

// Fast first paint for large databases: fetch only the first `cap` rows so the
// page server-renders quickly instead of waiting on every row. Returns
// `complete=false` when more rows exist, signalling the client to pull the
// full set (getDatabaseRows) in the background and swap it in — so filter /
// sort / search still operate on everything once loaded. Small databases come
// back complete and the client skips the second fetch entirely.
//
// Implementation: fetch cap+1 rows; if we got more than cap, there's more, so
// trim to cap and mark incomplete. Avoids a separate COUNT round trip.
export async function getDatabaseRowsFirstPage(
  databaseId: string,
  cap = 100,
): Promise<{
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
  complete: boolean;
}> {
  const supabase = await createAdminClient();
  const useDatabaseRows = await isFlagEnabled("WORKSPACE_READ_DATABASE_ROWS");
  const { rows, values } = await getDatabaseRowsImpl(
    databaseId,
    supabase,
    useDatabaseRows,
    cap + 1,
  );
  if (rows.length <= cap) {
    return { rows, values, complete: true };
  }
  const trimmed = rows.slice(0, cap);
  const trimmedValues: Record<string, Record<string, unknown>> = {};
  for (const r of trimmed) {
    if (values[r.id]) trimmedValues[r.id] = values[r.id];
  }
  return { rows: trimmed, values: trimmedValues, complete: false };
}

// Progressive chunk loader for large databases. The page SSRs the first page
// of rows (getDatabaseRowsFirstPage); the client then pulls the remainder in
// bounded windows via this action instead of one unbounded select-all — so
// neither the server query nor the response payload is ever unbounded, and
// rows stream in progressively. Fetches limit+1 to detect `hasMore` without a
// separate COUNT round trip. Offset is by row order (position), so the client
// just advances by however many rows it has already accumulated.
//
// UI-internal pagination helper (not an MCP-exposed business action) — the MCP
// row reads have their own paths, so no MCP tool mirror is needed.
export async function getDatabaseRowsPage(
  databaseId: string,
  offset: number,
  limit = 200,
): Promise<{
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
  hasMore: boolean;
}> {
  const supabase = await createAdminClient();
  const useDatabaseRows = await isFlagEnabled("WORKSPACE_READ_DATABASE_ROWS");
  const { rows, values } = await getDatabaseRowsImpl(
    databaseId,
    supabase,
    useDatabaseRows,
    limit + 1,
    offset,
  );
  if (rows.length <= limit) {
    return { rows, values, hasMore: false };
  }
  const trimmed = rows.slice(0, limit);
  const trimmedValues: Record<string, Record<string, unknown>> = {};
  for (const r of trimmed) {
    if (values[r.id]) trimmedValues[r.id] = values[r.id];
  }
  return { rows: trimmed, values: trimmedValues, hasMore: true };
}

async function getDatabaseRowsImpl(
  databaseId: string,
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  useDatabaseRows: boolean,
  limit?: number,
  // When offset is supplied alongside limit, fetch that window via .range()
  // (offset..offset+limit-1) instead of a leading .limit() — powers the
  // chunked progressive loader (getDatabaseRowsPage). Existing callers pass
  // no offset and keep their exact behaviour.
  offset?: number,
): Promise<{
  rows: WorkspacePage[];
  values: Record<string, Record<string, unknown>>;
}> {
  if (useDatabaseRows) {
    const workspaceDatabaseId = await resolveWorkspaceDatabaseId(
      supabase,
      databaseId,
    );
    if (workspaceDatabaseId) {
      const mirrorRowsQuery = supabase
        .from("database_rows")
        .select("*")
        .eq("database_id", workspaceDatabaseId)
        .eq("is_archived", false)
        .order("position");
      const [rowsResult, propsResult] = await Promise.all([
        offset != null && limit != null
          ? mirrorRowsQuery.range(offset, offset + limit - 1)
          : limit
            ? mirrorRowsQuery.limit(limit)
            : mirrorRowsQuery,
        supabase
          .from("database_properties")
          .select("*")
          .eq("database_id", databaseId),
      ]);

      if (rowsResult.error) {
        console.error(
          "Error fetching database_rows (mirror):",
          rowsResult.error,
        );
        return { rows: [], values: {} };
      }

      const mirrorRows = rowsResult.data ?? [];
      // Reshape to WorkspacePage so callers (table view, board view, etc.)
      // don't have to learn the new schema. parent_id is restored from the
      // legacy databaseId since database_rows.database_id points at the
      // workspace_databases entity.
      const rows: WorkspacePage[] = mirrorRows.map((r) => ({
        id: r.id as string,
        org_id: r.org_id as string,
        title: r.title as string,
        icon: r.icon as string | null,
        cover_url: r.cover_url as string | null,
        parent_id: databaseId,
        teamspace_id: null,
        page_type: "database_row",
        created_by: r.created_by as string | null,
        position: r.position as number,
        is_archived: r.is_archived as boolean,
        created_at: r.created_at as string,
        updated_at: r.updated_at as string,
      }));

      // properties JSONB was aggregated by dual-write/backfill from
      // database_row_values, so the values map is a direct copy.
      const values: Record<string, Record<string, unknown>> = {};
      for (const r of mirrorRows) {
        const props = (r.properties as Record<string, unknown>) ?? {};
        values[r.id as string] = { ...props };
      }

      // Rollups still need to be computed at read time — they reference
      // cross-database state and aren't safely materialized in a JSONB.
      const properties = (propsResult.data ?? []) as DatabaseProperty[];
      await computeRollups(supabase, properties, rows, values);

      return { rows, values };
    }
    // Fall through to legacy path if mirror lookup failed (defensive).
    console.warn(
      "[Phase 4b] no workspace_databases mirror for",
      databaseId,
      "— falling back to legacy read",
    );
  }

  // Get all rows — exclude content/threads_yjs_state (large JSONB, not needed for views)
  const legacyRowsQuery = supabase
    .from("workspace_pages")
    .select(
      "id, org_id, title, icon, cover_url, parent_id, page_type, position, is_archived, created_at, updated_at, created_by, teamspace_id",
    )
    .eq("parent_id", databaseId)
    .eq("page_type", "database_row")
    .eq("is_archived", false)
    .order("position");
  const { data: rows, error: rowsError } = await (offset != null &&
  limit != null
    ? legacyRowsQuery.range(offset, offset + limit - 1)
    : limit
      ? legacyRowsQuery.limit(limit)
      : legacyRowsQuery);

  if (rowsError) {
    console.error("Error fetching database rows:", rowsError);
    return { rows: [], values: {} };
  }

  if (!rows?.length) return { rows: [], values: {} };

  const rowIds = rows.map((r) => r.id);

  // Fetch this database's properties and row values in parallel. We need
  // the properties to know which cells are rollups that we must compute.
  const [valuesResult, propsResult] = await Promise.all([
    supabase.from("database_row_values").select("*").in("row_id", rowIds),
    supabase
      .from("database_properties")
      .select("*")
      .eq("database_id", databaseId),
  ]);

  if (valuesResult.error) {
    console.error("Error fetching row values:", valuesResult.error);
    return { rows: rows as WorkspacePage[], values: {} };
  }

  // Organize values by row_id -> property_id -> value
  const values: Record<string, Record<string, unknown>> = {};
  for (const v of valuesResult.data || []) {
    if (!values[v.row_id]) values[v.row_id] = {};
    values[v.row_id][v.property_id] = v.value;
  }

  // Compute rollups — writes into `values` in place.
  const properties = (propsResult.data || []) as DatabaseProperty[];
  await computeRollups(supabase, properties, rows as WorkspacePage[], values);

  return { rows: rows as WorkspacePage[], values };
}

// Compute every rollup property for a set of rows.
//
// A rollup property references:
//   - a relation property in THIS database (`relation_property_id`) whose
//     stored value is an array of related row IDs
//   - a target property in the RELATED database (`target_property_id`)
//   - an aggregation function
//
// We group rollups by `(related_database_id, target_property_id)` and
// batch-fetch the target values for every related row in a single query
// per target property, then pull + aggregate per source row. No N+1.
//
// Mutates `values` in place: writes the computed result into
// values[rowId][rollupPropId].
async function computeRollups(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  properties: DatabaseProperty[],
  rows: WorkspacePage[],
  values: Record<string, Record<string, unknown>>,
): Promise<void> {
  const propsById = new Map(properties.map((p) => [p.id, p]));
  const rollups = properties.filter((p) => p.type === "rollup");
  if (rollups.length === 0) return;

  // Phase 1: collect every related row id referenced by any relation that a
  // rollup on this DB follows. Skip rollups with bad config.
  const relatedIdsByTarget = new Map<string, Set<string>>(); // targetPropId -> set of related row ids
  type Plan = {
    rollupProp: DatabaseProperty;
    relationProp: DatabaseProperty;
    targetPropId: string;
    aggregation: ReturnType<typeof parseRollupConfig> extends infer R
      ? R extends { aggregation: infer A }
        ? A
        : never
      : never;
  };
  const plans: Plan[] = [];

  for (const rollup of rollups) {
    const cfg = parseRollupConfig(
      rollup.options as Record<string, unknown> | null,
    );
    if (!cfg) continue;
    const relationProp = propsById.get(cfg.relation_property_id);
    if (!relationProp || relationProp.type !== "relation") continue;

    plans.push({
      rollupProp: rollup,
      relationProp,
      targetPropId: cfg.target_property_id,
      aggregation: cfg.aggregation,
    });

    // Collect related row ids from every source row.
    let bucket = relatedIdsByTarget.get(cfg.target_property_id);
    if (!bucket) {
      bucket = new Set<string>();
      relatedIdsByTarget.set(cfg.target_property_id, bucket);
    }
    for (const row of rows) {
      const raw = values[row.id]?.[relationProp.id];
      if (Array.isArray(raw)) {
        for (const id of raw) if (typeof id === "string") bucket.add(id);
      } else if (typeof raw === "string" && raw) {
        bucket.add(raw);
      }
    }
  }

  if (plans.length === 0) return;

  // Phase 2: batch fetch target values — one query per unique target
  // property id. Also fetch titles for all related rows (so rollups whose
  // target is a title-ish property still work, and so show_original can
  // render a useful label).
  const allRelatedIds = new Set<string>();
  for (const ids of relatedIdsByTarget.values())
    for (const id of ids) allRelatedIds.add(id);

  const fetchTargetValues = async () => {
    const targetPropIds = [...relatedIdsByTarget.keys()];
    if (targetPropIds.length === 0 || allRelatedIds.size === 0) return [];
    const { data, error } = await supabase
      .from("database_rows")
      .select("id, properties")
      .in("id", [...allRelatedIds]);
    if (error) {
      console.error("Error fetching rollup target values:", error);
      return [];
    }
    // Reshape JSONB properties back into (row_id, property_id, value)
    // tuples to keep the existing aggregation logic untouched. Filter
    // in JS rather than at the DB — for typical row counts (<200) the
    // pass is faster than per-property GIN sub-queries.
    const targetPropSet = new Set(targetPropIds);
    const tuples: Array<{
      row_id: string;
      property_id: string;
      value: unknown;
    }> = [];
    for (const row of data || []) {
      const props = (row.properties as Record<string, unknown>) ?? {};
      for (const [propId, value] of Object.entries(props)) {
        if (targetPropSet.has(propId)) {
          tuples.push({
            row_id: row.id as string,
            property_id: propId,
            value,
          });
        }
      }
    }
    return tuples;
  };

  // We piggy-back is_archived on the title fetch so we can skip archived
  // (trashed) rows when aggregating. Without this filter the rollup kept
  // counting / summing rows the user soft-deleted — the user-visible drift
  // was "Sum of Hours = 50" stayed 50 after archiving the 20-hour row,
  // until the row was permanently purged from trash. Notion excludes
  // archived rows from rollups; we now match.
  const fetchRelatedRows = async () => {
    if (allRelatedIds.size === 0) return [];
    const { data, error } = await supabase
      .from("workspace_pages")
      .select("id, title, is_archived")
      .in("id", [...allRelatedIds]);
    if (error) {
      console.error("Error fetching rollup related page titles:", error);
      return [];
    }
    return data || [];
  };

  const [targetValues, relatedRows] = await Promise.all([
    fetchTargetValues(),
    fetchRelatedRows(),
  ]);

  // Index target values by (propId, rowId) -> value
  const targetValueMap = new Map<string, unknown>();
  for (const v of targetValues) {
    targetValueMap.set(`${v.property_id}|${v.row_id}`, v.value);
  }
  const titleByRowId = new Map<string, string>();
  const liveIds = new Set<string>();
  for (const r of relatedRows) {
    titleByRowId.set(r.id as string, (r.title as string) ?? "");
    if (!(r.is_archived as boolean)) liveIds.add(r.id as string);
  }

  // Phase 3: compute each rollup per source row.
  for (const plan of plans) {
    for (const row of rows) {
      const relRaw = values[row.id]?.[plan.relationProp.id];
      const relatedIds: string[] = (
        Array.isArray(relRaw)
          ? relRaw.filter((x): x is string => typeof x === "string")
          : typeof relRaw === "string" && relRaw
            ? [relRaw]
            : []
      ).filter((id) => liveIds.has(id));

      const collected: unknown[] = relatedIds.map((id) => {
        const v = targetValueMap.get(`${plan.targetPropId}|${id}`);
        // Fall back to the related page's title when no property value
        // was stored — mirrors how Notion treats unset cells that point
        // at a title-backed column.
        if (v === undefined) return titleByRowId.get(id) ?? null;
        return v;
      });

      if (!values[row.id]) values[row.id] = {};
      values[row.id][plan.rollupProp.id] = applyRollup(
        collected,
        plan.aggregation,
      );
    }
  }
}

// ============================================================
// Database Views
// ============================================================

export async function getDatabaseViews(
  databaseId: string,
): Promise<DatabaseView[]> {
  const supabase = await createAdminClient();
  const workspaceDatabaseId = await resolveWorkspaceDatabaseId(
    supabase,
    databaseId,
  );
  if (!workspaceDatabaseId) return [];

  const { data, error } = await supabase
    .from("database_views")
    .select("*")
    .eq("workspace_database_id", workspaceDatabaseId)
    .order("position");

  if (error) {
    console.error("Error fetching database views:", error);
    return [];
  }

  return (data || []) as DatabaseView[];
}

// ============================================================
// Page Org Resolution (cross-org write helper)
// ============================================================

/**
 * Resolve a page's stored org_id. Use this instead of the user's
 * selected-org cookie as the tenant filter for any page-scoped
 * mutation. Cross-org workspace nav (a user's selected org ≠ the
 * org of the page they're editing) made cookie-based filters silently
 * no-op every UPDATE. Returns null if the page doesn't exist.
 *
 * Pattern:
 *   const orgId = await resolvePageOrgId(supabase, pageId);
 *   if (!orgId) return false;
 *   await supabase.from("workspace_pages").update({...}).eq("id", pageId).eq("org_id", orgId);
 *
 * The lookup is cheap (single-row primary-key fetch) and runs on the
 * admin client so RLS doesn't hide the row.
 */
async function resolvePageOrgId(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  pageId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("workspace_pages")
    .select("org_id")
    .eq("id", pageId)
    .single();
  return (data?.org_id as string | undefined) ?? null;
}

/**
 * Delete/archive gate: a non-owner may remove ONLY content they created
 * themselves (`created_by` === their id). The org_owner can remove anything.
 * Content the owner created — OR with no recorded author (legacy/seeded NULL
 * `created_by`, which belongs to the workspace) — is protected from members,
 * since `null === user.id` is false. Members keep full create/read/update;
 * this gate only governs delete + archive. Checked at the top-level page being
 * mutated — recursive children still cascade.
 */
async function canMutatePageByAuthor(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  pageId: string,
  user: { id: string; role: string },
): Promise<boolean> {
  if (user.role === "org_owner") return true;
  const { data: page } = await supabase
    .from("workspace_pages")
    .select("created_by")
    .eq("id", pageId)
    .maybeSingle();
  return (page?.created_by as string | null | undefined) === user.id;
}

// ============================================================
// Page Content Update (with version history)
// ============================================================

// A content payload is "degenerate" when it carries no real text — either
// no blocks at all, or a single empty paragraph (BlockNote's default
// when the editor renders against an empty Yjs fragment). Saving a
// degenerate payload over a populated DB is the data-loss path we hit
// on the 147-page Script set on 2026-05-07.
function isDegenerateContent(content: unknown): boolean {
  if (!Array.isArray(content)) return true;
  if (content.length === 0) return true;
  for (const b of content as Array<Record<string, unknown>>) {
    if (!b || typeof b !== "object") continue;
    const inner = b.content;
    const children = b.children;
    if (Array.isArray(inner) && inner.length > 0) return false;
    if (Array.isArray(children) && children.length > 0) return false;
    // Custom blocks like databaseEmbed / pageMention have meaningful props
    // and no `content`. Treat any non-paragraph type as real content too.
    const t = typeof b.type === "string" ? (b.type as string) : "";
    if (t && t !== "paragraph") return false;
  }
  return true;
}

// Collect every referenced child/database id from a blocks array — pageLink
// BLOCKS, databaseEmbed BLOCKS, AND inline pageMentions (the shape the
// /page slash command inserts inside a paragraph). The stomp guard treats
// all of them as references a stale save must not silently erase. Inline
// pageMentions used to be invisible here, so a stale tab could wipe a
// sub-page link from the body while the child page lived on orphaned
// (reported 2026-06-03, page test-loader).
function collectReferenceIds(blocks: unknown): Set<string> {
  const ids = new Set<string>();
  if (!Array.isArray(blocks)) return ids;
  for (const b of blocks as Array<Record<string, unknown>>) {
    if (!b || typeof b !== "object") continue;
    const props = b.props as
      | { pageId?: unknown; databaseId?: unknown }
      | undefined;
    if (b.type === "pageLink" && typeof props?.pageId === "string") {
      ids.add(props.pageId);
    } else if (
      b.type === "databaseEmbed" &&
      typeof props?.databaseId === "string"
    ) {
      ids.add(props.databaseId);
    }
    const inline = b.content;
    if (Array.isArray(inline)) {
      for (const c of inline) {
        if (
          c &&
          typeof c === "object" &&
          (c as { type?: string }).type === "pageMention" &&
          typeof (c as { props?: { pageId?: unknown } }).props?.pageId ===
            "string"
        ) {
          ids.add((c as { props: { pageId: string } }).props.pageId);
        }
      }
    }
  }
  return ids;
}

// Walk a content tree and replace inline `link` items whose href points at
// a workspace page (matches /workspace/<slug>-<32hex>) with a pageMention
// referencing that page. Standalone pageMentions render as block-style
// cards (mention.tsx); inline pageMentions render as small underlined
// pills — both are correct page-reference UI vs. a raw text hyperlink.
// Called at save time so dropped or pasted workspace URLs auto-upgrade
// into structured references without a separate cleanup migration.
const WORKSPACE_HREF_RE = /\/workspace\/[^/?#]*?([a-f0-9]{32})(?:[/?#]|$)/i;
function expandCompactUuid(compact: string): string {
  return `${compact.slice(0, 8)}-${compact.slice(8, 12)}-${compact.slice(12, 16)}-${compact.slice(16, 20)}-${compact.slice(20, 32)}`.toLowerCase();
}
function transformWorkspaceLinksToMentions(content: unknown): unknown {
  if (!Array.isArray(content)) return content;
  return content.map((block) => {
    if (!block || typeof block !== "object") return block;
    const b = block as Record<string, unknown>;
    const out: Record<string, unknown> = { ...b };
    if (Array.isArray(b.content)) {
      out.content = (b.content as unknown[]).map((item) => {
        if (!item || typeof item !== "object") return item;
        const inline = item as Record<string, unknown>;
        if (inline.type !== "link" || typeof inline.href !== "string") {
          return item;
        }
        const m = (inline.href as string).match(WORKSPACE_HREF_RE);
        if (!m) return item;
        // Best-effort title: most BN link inlines carry a single text run.
        const linkContent = Array.isArray(inline.content)
          ? (inline.content as Array<{ text?: unknown }>)
          : [];
        const linkText = linkContent
          .map((c) => (typeof c.text === "string" ? c.text : ""))
          .join("")
          .trim();
        return {
          type: "pageMention",
          props: {
            pageId: expandCompactUuid(m[1]),
            pageTitle: linkText || "Untitled",
            pageIcon: "",
          },
        };
      });
    }
    if (Array.isArray(b.children)) {
      out.children = transformWorkspaceLinksToMentions(b.children);
    }
    return out;
  });
}

export async function updatePageContent(
  pageId: string,
  content: unknown[],
): Promise<boolean | "stale"> {
  const user = await getCurrentUser();
  if (!user) return false;
  if (!(await canEditWorkspacePage(pageId, user))) return false;

  const supabase = await createAdminClient();

  const pageOrgId = await resolvePageOrgId(supabase, pageId);
  if (!pageOrgId) return false;

  // Get current content before overwriting (for version snapshot)
  const { data: currentPage } = await supabase
    .from("workspace_pages")
    .select("title, content, updated_at")
    .eq("id", pageId)
    .eq("org_id", pageOrgId)
    .single();

  // SAVE GUARD (added 2026-05-07): refuse to overwrite populated content
  // with a degenerate save. Triggered by the dual-write defect that left
  // 147 pages' workspace_blocks rows empty — opening one of those pages
  // rendered an empty editor whose autosave then wrote the empty state
  // back to workspace_pages.content, destroying the legacy text. 11
  // pages were lost before this guard landed; the rest are protected
  // until the backfill restores the mirror.
  //
  // Logic: if the incoming payload is degenerate AND the existing DB
  // row has real content, return success without writing. The editor's
  // session-local Yjs state is preserved (Liveblocks holds it), but
  // the server-side DB stays intact. A real "user emptied the page"
  // intent still reaches this path with isDegenerateContent(current) =
  // true (DB also empty or near-empty), so the guard doesn't block
  // legitimate clears.
  if (
    isDegenerateContent(content) &&
    currentPage?.content &&
    !isDegenerateContent(currentPage.content)
  ) {
    console.warn(
      `[updatePageContent] BLOCKED degenerate overwrite of populated page ${pageId} — DB has ${
        Array.isArray(currentPage.content)
          ? (currentPage.content as unknown[]).length
          : "?"
      } blocks, payload has ${content.length}`,
    );
    // Blocked to protect data (empty/degenerate payload over a populated
    // page — the classic empty-editor stomp). Signal the client so it can
    // warn the user that THIS tab's save didn't apply.
    return "stale";
  }

  // STOMP GUARD (added 2026-05-19): a tab that was open before the v3
  // pageLink / databaseEmbed migration holds a Y.Doc in memory with
  // the pre-migration content. When that tab autosaves, it pushes its
  // stale state and erases the references the migration just added —
  // databaseEmbed for "Pipeline" disappears, pageLink for "test-page"
  // disappears, and the page renders as bare paragraphs again. The
  // existing isDegenerateContent guard doesn't catch it because the
  // payload IS structured (it has a paragraph with an inline
  // pageMention, for example) — just not the structure the DB now has.
  //
  // Heuristic: refuse the save when the payload would erase EVERY
  // reference (pageLink BLOCK or databaseEmbed BLOCK at the top
  // level) that currently exists in the DB AND whose target child
  // page still exists. Inline pageMentions in the payload don't count
  // — those are a different shape and a user explicitly converting a
  // pageLink to an inline mention isn't the scenario we're guarding
  // against. Legitimate single-reference removals still go through
  // because we only block when ALL references are wiped at once.
  if (currentPage?.content && Array.isArray(currentPage.content)) {
    // pageLink / databaseEmbed BLOCKS + inline pageMentions (see helper).
    const dbReferencedChildIds = collectReferenceIds(currentPage.content);
    if (dbReferencedChildIds.size > 0) {
      const incomingReferencedChildIds = collectReferenceIds(content);
      // Every DB reference is gone in the incoming payload — that's
      // the stale-Yjs stomp signature. Check whether the children
      // referenced in DB still exist (unarchived); if so, refuse.
      const removedAllDbRefs = [...dbReferencedChildIds].every(
        (id) => !incomingReferencedChildIds.has(id),
      );
      if (removedAllDbRefs) {
        const { data: livingChildren } = await supabase
          .from("workspace_pages")
          .select("id")
          .in("id", [...dbReferencedChildIds])
          .eq("is_archived", false);
        const stillExist = new Set(
          (livingChildren as Array<{ id: string }> | null)?.map((r) => r.id) ??
            [],
        );
        if (stillExist.size === dbReferencedChildIds.size) {
          console.warn(
            `[updatePageContent] BLOCKED stale autosave on page ${pageId} — payload would erase ${dbReferencedChildIds.size} child reference(s) whose target children still exist (likely pre-migration Yjs stomp).`,
          );
          // Blocked to protect data (stale-tab payload would erase live
          // references). Signal the client to warn the user to refresh.
          return "stale";
        }
      }
    }
  }

  // Auto-upgrade any inline workspace-URL hyperlinks (dropped or pasted) to
  // proper pageMentions before they hit storage. From this point on the
  // payload is normalized: the editor reads back structured references and
  // renders them as block-style cards instead of raw underlined links.
  content = transformWorkspaceLinksToMentions(content) as unknown[];

  // Save version snapshot if content has changed (throttle: max 1 version per 30s)
  if (currentPage?.content) {
    const lastUpdated = currentPage.updated_at
      ? new Date(currentPage.updated_at).getTime()
      : 0;
    const now = Date.now();
    if (now - lastUpdated > 30_000) {
      await supabase.from("page_versions").insert({
        page_id: pageId,
        org_id: pageOrgId,
        title: currentPage.title || "",
        content: currentPage.content,
        edited_by: user.id || null,
      });
    }
  }

  const { error } = await supabase
    .from("workspace_pages")
    .update({ content })
    .eq("id", pageId)
    .eq("org_id", pageOrgId);

  if (error) {
    console.error("Error updating page content:", error);
    return false;
  }

  // workspace_blocks rebuild is handled by the workspace_pages content
  // trigger (migration 00093). It runs inside the UPDATE transaction
  // above, so workspace_blocks is fresh by the time syncPageReferences
  // walks it for backlink FKs.

  // Rebuild backlinks index for this source page. Awaited so readers
  // see a consistent (content + backlinks) snapshot.
  await syncPageReferences(pageId, pageOrgId, content);

  // Push a realtime "page changed" event so anonymous /share viewers update
  // live (no polling). Best-effort — never blocks the save.
  const { broadcastPageUpdate } = await import("@/lib/realtime/broadcast");
  await broadcastPageUpdate(pageId);

  return true;
}

// Sister of updatePageContent — writes the trailing BlockEditor's
// document into workspace_pages.content_after so it doesn't clobber
// the primary content JSONB. Used on pages that host an inline
// database where we render two editors (one above the DB, one below).
export async function updatePageContentAfter(
  pageId: string,
  content: unknown[],
): Promise<boolean | "stale"> {
  const user = await getCurrentUser();
  if (!user) return false;
  if (!(await canEditWorkspacePage(pageId, user))) return false;

  const supabase = await createAdminClient();
  const pageOrgId = await resolvePageOrgId(supabase, pageId);
  if (!pageOrgId) return false;

  // Same save guard as updatePageContent — see notes there.
  const { data: currentRow } = await supabase
    .from("workspace_pages")
    .select("content_after")
    .eq("id", pageId)
    .eq("org_id", pageOrgId)
    .single();
  if (
    isDegenerateContent(content) &&
    currentRow?.content_after &&
    !isDegenerateContent(currentRow.content_after)
  ) {
    console.warn(
      `[updatePageContentAfter] BLOCKED degenerate overwrite of populated content_after on page ${pageId}`,
    );
    // Blocked to protect data; signal the client to warn (stale tab).
    return "stale";
  }

  // Auto-upgrade workspace-URL hyperlinks to pageMentions on the trailing
  // editor too — same rationale as updatePageContent above.
  content = transformWorkspaceLinksToMentions(content) as unknown[];

  const { error } = await supabase
    .from("workspace_pages")
    .update({ content_after: content })
    .eq("id", pageId)
    .eq("org_id", pageOrgId);

  if (error) {
    console.error("Error updating page content_after:", error);
    return false;
  }

  // Mentions in the trailing editor count as backlinks too, so walk
  // both columns when syncing. Pull the primary content back so the
  // rebuilt index reflects the union.
  const { data: page } = await supabase
    .from("workspace_pages")
    .select("content")
    .eq("id", pageId)
    .eq("org_id", user.org_id)
    .single();
  const combined = [...((page?.content as unknown[]) || []), ...content];
  await syncPageReferences(pageId, user.org_id, combined);

  // Realtime push for /share viewers — see updatePageContent.
  const { broadcastPageUpdate } = await import("@/lib/realtime/broadcast");
  await broadcastPageUpdate(pageId);

  return true;
}

// Rewrites block_references for a source page to match the current content.
// Walks workspace_blocks rows for this page, emits (source_block_id,
// target_page_id) mention rows, and keeps the index pointed at the new
// schema only.
async function syncPageReferences(
  sourcePageId: string,
  orgId: string,
  content: unknown,
): Promise<void> {
  const supabase = await createAdminClient();
  await syncBlockReferenceMentions(supabase, sourcePageId, orgId, content);
}

// Wipes mention-type rows for blocks on this page, then inserts fresh
// ones derived from the new content. Best-effort: failures log and
// return — getPageBacklinks gracefully renders an empty list.
async function syncBlockReferenceMentions(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  sourcePageId: string,
  orgId: string,
  content: unknown,
): Promise<void> {
  // 1. Find every block currently on this page (workspace_blocks was
  //    just resynced by the caller, so this is fresh). We need the id
  //    set both to scope the delete and to validate insert FKs.
  const { data: blocks, error: blocksErr } = await supabase
    .from("workspace_blocks")
    .select("id")
    .eq("page_id", sourcePageId);
  if (blocksErr) {
    console.error(
      "[dual-write] block_references read blocks failed:",
      blocksErr,
    );
    return;
  }
  const blockIds = new Set((blocks ?? []).map((b) => b.id as string));
  if (blockIds.size === 0) return;

  // 2. Wipe stale mention rows scoped to this page's blocks.
  const { error: delErr } = await supabase
    .from("block_references")
    .delete()
    .in("source_block_id", [...blockIds])
    .eq("ref_type", "mention");
  if (delErr) {
    console.error("[dual-write] block_references delete failed:", delErr);
    return;
  }

  // 3. Walk content, emit (blockId, targetPageId) pairs.
  const refs = extractPageMentionsWithBlocks(content).filter(
    (m) => m.targetPageId !== sourcePageId && blockIds.has(m.blockId),
  );
  if (refs.length === 0) return;

  // 4. Validate target pages exist in same org (mirror legacy check).
  const targetIds = [...new Set(refs.map((r) => r.targetPageId))];
  const { data: valid } = await supabase
    .from("workspace_pages")
    .select("id")
    .in("id", targetIds)
    .eq("org_id", orgId);
  const validTargets = new Set((valid ?? []).map((p) => p.id as string));

  const rows = refs
    .filter((r) => validTargets.has(r.targetPageId))
    .map((r) => ({
      org_id: orgId,
      source_block_id: r.blockId,
      target_page_id: r.targetPageId,
      ref_type: "mention" as const,
    }));
  if (rows.length === 0) return;

  const { error: insErr } = await supabase
    .from("block_references")
    .insert(rows);
  if (insErr) {
    console.error("[dual-write] block_references insert failed:", insErr);
  }
}

// Pages that link TO a given target page. Used by the "Linked from"
// section rendered in the page footer. Resolves via
// block_references → workspace_blocks.page_id; PostgREST needs the
// explicit FK name because block_references has two FKs to
// workspace_blocks (source_block_id + target_block_id) and we want
// the source side.
export async function getPageBacklinks(
  targetPageId: string,
): Promise<WorkspacePage[]> {
  const user = await getCurrentUser();
  if (!user) return [];

  const supabase = await createAdminClient();

  const { data: refs, error: refsErr } = await supabase
    .from("block_references")
    .select(
      "source_block_id, workspace_blocks!block_references_source_block_id_fkey!inner(page_id)",
    )
    .eq("target_page_id", targetPageId)
    .eq("org_id", user.org_id)
    .eq("ref_type", "mention");

  if (refsErr) {
    console.error("Error fetching backlinks:", refsErr);
    return [];
  }

  const sourceIds = [
    ...new Set(
      (refs ?? [])
        .map((r) => {
          const wb = r.workspace_blocks as unknown as {
            page_id: string | null;
          } | null;
          return wb?.page_id ?? null;
        })
        .filter((id): id is string => !!id && id !== targetPageId),
    ),
  ];
  if (sourceIds.length === 0) return [];

  const { data: pages, error: pagesErr } = await supabase
    .from("workspace_pages")
    .select(
      "id, org_id, title, icon, cover_url, parent_id, page_type, position, is_archived, created_at, updated_at, created_by, teamspace_id",
    )
    .in("id", sourceIds)
    .eq("is_archived", false);

  if (pagesErr) {
    console.error("Error fetching backlink source pages:", pagesErr);
    return [];
  }
  return (pages || []) as WorkspacePage[];
}

// ============================================================
// Page Version History
// ============================================================

export interface PageVersion {
  id: string;
  page_id: string;
  title: string;
  content: unknown[];
  edited_by: string | null;
  created_at: string;
  editor_name?: string;
}

export async function getPageVersions(
  pageId: string,
  limit = 50,
): Promise<PageVersion[]> {
  const user = await getCurrentUser();
  if (!user) return [];

  const supabase = await createAdminClient();

  const { data, error } = await supabase
    .from("page_versions")
    .select("id, page_id, title, content, edited_by, created_at")
    .eq("page_id", pageId)
    .eq("org_id", user.org_id)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("Error fetching page versions:", error);
    return [];
  }

  if (!data?.length) return [];

  // Resolve editor names
  const editorIds = [
    ...new Set(data.filter((v) => v.edited_by).map((v) => v.edited_by!)),
  ];
  const nameMap = new Map<string, string>();

  if (editorIds.length > 0) {
    const { data: people } = await supabase
      .from("people")
      .select("id, name")
      .in("id", editorIds);
    for (const p of people || []) {
      nameMap.set(p.id, p.name);
    }
  }

  return data.map((v) => ({
    ...v,
    content: v.content as unknown[],
    editor_name: v.edited_by
      ? nameMap.get(v.edited_by) || "Unknown"
      : undefined,
  }));
}

export async function restorePageVersion(
  pageId: string,
  versionId: string,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();
  const pageOrgId = await resolvePageOrgId(supabase, pageId);
  if (!pageOrgId) return false;

  // Get the version to restore
  const { data: version } = await supabase
    .from("page_versions")
    .select("content, title")
    .eq("id", versionId)
    .eq("page_id", pageId)
    .eq("org_id", pageOrgId)
    .single();

  if (!version) return false;

  // Save current state as a version before restoring
  const { data: currentPage } = await supabase
    .from("workspace_pages")
    .select("title, content")
    .eq("id", pageId)
    .single();

  if (currentPage) {
    await supabase.from("page_versions").insert({
      page_id: pageId,
      org_id: pageOrgId,
      title: currentPage.title || "",
      content: currentPage.content,
      edited_by: user.id || null,
    });
  }

  // Restore the version
  const { error } = await supabase
    .from("workspace_pages")
    .update({ content: version.content })
    .eq("id", pageId)
    .eq("org_id", pageOrgId);

  if (error) {
    console.error("Error restoring page version:", error);
    return false;
  }

  return true;
}

// ============================================================
// Page Title Update
// ============================================================

export async function updatePageTitle(
  pageId: string,
  title: string,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  // Edit gate and org resolution are independent reads on the same page —
  // run them together so the cross-region cost is one round-trip, not two.
  const [canEdit, pageOrgId] = await Promise.all([
    canEditWorkspacePage(pageId, user),
    resolvePageOrgId(supabase, pageId),
  ]);
  if (!canEdit || !pageOrgId) return false;

  const { error } = await supabase
    .from("workspace_pages")
    .update({ title })
    .eq("id", pageId)
    .eq("org_id", pageOrgId);

  if (error) {
    console.error("Error updating page title:", error);
    return false;
  }

  // Mirror to database_rows / workspace_databases handled by trigger
  // workspace_pages_mirror_metadata_trigger (migration 00101).

  // Bust ONLY the unstable_cache layers that show this title elsewhere — each
  // has a 60-300s TTL, so without these tag busts the breadcrumb / sidebar /
  // parent grid / home grid keep serving the stale "Untitled":
  //   - getWorkspaceTree     (sidebar nav + home grid)
  //   - getWorkspaceChildren (sub-pages grid on the parent)
  //   - getPageAncestors     (breadcrumb on this page + every descendant)
  // We deliberately do NOT revalidatePath(..., "layout") here: from a server
  // action that broad invalidation makes Next refetch the ENTIRE workspace
  // layout RSC tree on every rename — the heavy duplicate `workspace?_rsc=`
  // storm the user saw. The targeted tag busts above, plus the client's
  // router.replace (new-slug page segment) and the tree-changed broadcast
  // (sidebar), already refresh every surface that shows the title.
  const { updateTag } = await import("next/cache");
  updateTag("workspace-tree");
  updateTag("workspace-children");
  updateTag("page-ancestors");

  // Realtime push for /share viewers — a shared page's title changed.
  const { broadcastPageUpdate } = await import("@/lib/realtime/broadcast");
  await broadcastPageUpdate(pageId);

  return true;
}

// ============================================================
// Move top-level page between Private and a teamspace
// ============================================================
// Used by the sidebar's Private section to promote a private page or
// database into a shared teamspace. Org_owner-only — promoting a page
// changes who can see it (creator → all team members), so the action
// is gated to admins. Top-level pages only; sub-pages inherit access
// from their parent and changing teamspace_id on them would split the
// chain in confusing ways.
export async function movePageToTeamspace(
  pageId: string,
  teamspaceId: string | null,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;
  if (user.role !== "org_owner") return false;

  const supabase = await createAdminClient();

  // Fetch the page and the target teamspace together — the org-match check
  // needs page.org_id, but the reads themselves are independent, so one
  // round-trip instead of two. (No teamspace read for a move to Private.)
  const [pageResult, tsResult] = await Promise.all([
    supabase
      .from("workspace_pages")
      .select("id, org_id, parent_id")
      .eq("id", pageId)
      .single(),
    teamspaceId
      ? supabase
          .from("workspace_teamspaces")
          .select("id, org_id")
          .eq("id", teamspaceId)
          .single()
      : Promise.resolve({ data: null }),
  ]);

  const page = pageResult.data;
  if (!page) return false;
  if (page.parent_id) return false;

  if (teamspaceId) {
    const ts = tsResult.data as { id: string; org_id: string } | null;
    if (!ts || ts.org_id !== page.org_id) return false;
  }

  const { error } = await supabase
    .from("workspace_pages")
    .update({ teamspace_id: teamspaceId })
    .eq("id", pageId)
    .eq("org_id", page.org_id);

  if (error) {
    console.error("Error moving page to teamspace:", error);
    return false;
  }

  const { revalidatePath, updateTag } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");
  updateTag("workspace-tree");
  updateTag("workspace-children");
  updateTag("teamspaces");
  return true;
}

// ============================================================
// Row Value Update (editable properties)
// ============================================================

export async function updateRowValue(
  rowId: string,
  propertyId: string,
  value: unknown,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  // Block writes from viewers with read/comment access. The row id is
  // also a page id (database rows live in workspace_pages), so the
  // same access resolver applies. Org_owners short-circuit inside
  // the helper.
  if (!(await canEditWorkspacePage(rowId, user))) return false;

  const supabase = await createAdminClient();

  // Fetch property metadata (for relation handling) and the row's
  // current properties (for bidirectional diff) in parallel BEFORE the
  // patch lands, so the diff against the new value is correct. The
  // previous implementation read post-update and the diff was always
  // empty — bidirectional sync ran but added nothing/removed nothing.
  const [propResult, oldRowResult] = await Promise.all([
    supabase
      .from("database_properties")
      .select("type, options")
      .eq("id", propertyId)
      .single(),
    supabase
      .from("database_rows")
      .select("properties")
      .eq("id", rowId)
      .maybeSingle(),
  ]);

  // Apply the patch atomically server-side. NULL value removes the key.
  const valueToSend: Json = value === undefined ? null : (value as Json);
  const { error: patchError } = await supabase.rpc(
    "patch_database_row_property",
    {
      p_row_id: rowId,
      p_property_id: propertyId,
      p_value: valueToSend,
    },
  );
  if (patchError) {
    console.error("Error patching row property:", patchError);
    return false;
  }

  // Bidirectional relation sync — propagate adds/removes to the reverse
  // property on related rows. Diff is computed against oldRowResult,
  // which was fetched before the patch above.
  const prop = propResult.data;
  if (prop?.type === "relation") {
    const opts = prop.options as Record<string, unknown> | null;
    const reversePropertyId = opts?.reverse_property_id as string | undefined;
    if (reversePropertyId && opts?.is_bidirectional) {
      const newIds = Array.isArray(value) ? (value as string[]) : [];
      const oldProps =
        (oldRowResult.data?.properties as Record<string, unknown>) ?? {};
      const oldRaw = oldProps[propertyId];
      const oldIds = Array.isArray(oldRaw) ? (oldRaw as string[]) : [];
      const added = newIds.filter((id) => !oldIds.includes(id));
      const removed = oldIds.filter((id) => !newIds.includes(id));

      // relation_add_id / relation_remove_id are atomic and idempotent
      // server-side, so we can fire all reverse-property edits in
      // parallel without coordinating reads.
      await Promise.all([
        ...added.map((relatedRowId) =>
          supabase.rpc("relation_add_id", {
            p_row_id: relatedRowId,
            p_property_id: reversePropertyId,
            p_id_to_add: rowId,
          }),
        ),
        ...removed.map((relatedRowId) =>
          supabase.rpc("relation_remove_id", {
            p_row_id: relatedRowId,
            p_property_id: reversePropertyId,
            p_id_to_remove: rowId,
          }),
        ),
      ]);
    }
  }

  // Bust the getDatabaseRows cache so the next read sees the updated
  // value. Coarse "db-rows" tag covers every database in the org —
  // simpler than resolving the databaseId from the rowId for a
  // per-database tag, and the read TTL is 30 s so any over-broad
  // invalidation just costs the next-render's cache miss on adjacent
  // databases. Same rationale for the create/delete paths below.
  const { updateTag } = await import("next/cache");
  updateTag("db-rows");

  // Realtime push for /share viewers: a shared single row (its own page id)
  // and the shared parent database both reflect the change live.
  const { broadcastPageUpdate } = await import("@/lib/realtime/broadcast");
  const { data: rowPage } = await supabase
    .from("workspace_pages")
    .select("parent_id, title")
    .eq("id", rowId)
    .maybeSingle();
  await Promise.all([
    broadcastPageUpdate(rowId),
    rowPage?.parent_id
      ? broadcastPageUpdate(rowPage.parent_id as string)
      : Promise.resolve(),
  ]);

  // Person property → notify newly-assigned people (in-app + email + chat).
  // This is the SINGLE source for assignment notifications, so every surface
  // that edits a person cell inline (table / board / calendar) notifies the
  // same way the row-detail page does — that client-side path was the only
  // one wired before, so inline assigns silently notified nobody.
  //
  // The added-ids diff is computed against oldRowResult (fetched pre-patch).
  // The whole fan-out runs in after() — POST-response — so the write returns
  // with exactly the latency it had before; notifications never sit on the
  // user's critical path. Recipients are notified regardless of teamspace
  // visibility (an assignee is expected to be a workspace member already).
  if (prop?.type === "person") {
    const toIdArray = (raw: unknown): string[] =>
      Array.isArray(raw)
        ? (raw as unknown[]).map(String)
        : raw
          ? [String(raw)]
          : [];
    const oldProps =
      (oldRowResult.data?.properties as Record<string, unknown>) ?? {};
    const oldIds = toIdArray(oldProps[propertyId]);
    const newIds = toIdArray(value);
    const addedIds = newIds.filter(
      (id) => !oldIds.includes(id) && id !== user.id,
    );

    if (addedIds.length > 0) {
      const orgId = user.org_id;
      const actorName = user.name || "Someone";
      const rowTitle = (rowPage?.title as string | null) || "a row";
      const link = `/workspace/${rowId}`;
      const pageUrl = `https://v2okr.vercel.app${link}`;
      const { after } = await import("next/server");
      after(async () => {
        try {
          // In-app bell + email only. The Google Chat blast (sendWorkspaceAlert
          // channel message + per-person DM) is intentionally NOT called for
          // assignments — assignees get the inbox notification and an email,
          // not a chat ping. createNotification still owns the in-app insert
          // (preference-aware, 5-min deduped) and the email fire.
          const { createNotification } = await import("@/lib/workspace/notify");
          await Promise.allSettled(
            addedIds.map((personId) =>
              createNotification(
                personId,
                orgId,
                "workspace_assigned",
                `${actorName} assigned you in "${rowTitle}"`,
                undefined,
                link,
                { event: "assignment", actorName, pageTitle: rowTitle, pageUrl },
              ),
            ),
          );
        } catch (err) {
          console.error("[assignment] notify fan-out failed:", err);
        }
      });
    }
  }

  return true;
}

// ============================================================
// Relation & Rollup Helpers
// ============================================================

export async function getAvailableDatabases(
  orgSlug?: string,
): Promise<{ id: string; title: string }[]> {
  const user = await getCurrentUser();
  if (!user) return [];

  const supabase = await createAdminClient();

  // Resolve the org from the route's slug when callers provide it,
  // not from `user.org_id` / the selected-org cookie. The dialog
  // could be opened from an org URL the user navigated to without
  // explicitly switching the cookie — e.g. /org/ai-labs/... while
  // the cookie still points at Autometa — which used to surface
  // only the cookie-org's databases (a single "Untitled Database"
  // when the route org had 30). Caller-provided slug keeps the
  // list aligned with what the user is actually looking at.
  let orgId = user.org_id;
  if (orgSlug) {
    const { data: org } = await supabase
      .from("organizations")
      .select("id")
      .eq("slug", orgSlug)
      .single();
    if (org?.id) orgId = org.id as string;
  }

  const { data } = await supabase
    .from("workspace_pages")
    .select("id, title")
    .eq("org_id", orgId)
    .eq("page_type", "database")
    .eq("is_archived", false)
    .order("title");

  return data || [];
}

export async function getRelatedDatabaseRows(
  databaseId: string,
): Promise<{ id: string; title: string }[]> {
  const supabase = await createAdminClient();
  const { data } = await supabase
    .from("workspace_pages")
    .select("id, title")
    .eq("parent_id", databaseId)
    .eq("page_type", "database_row")
    .eq("is_archived", false)
    .order("title");

  return data || [];
}

export async function getRelatedRowTitles(
  rowIds: string[],
): Promise<Record<string, string>> {
  if (!rowIds.length) return {};

  const supabase = await createAdminClient();
  const { data } = await supabase
    .from("workspace_pages")
    .select("id, title")
    .in("id", rowIds);

  const map: Record<string, string> = {};
  for (const row of data || []) {
    map[row.id] = row.title || "Untitled";
  }
  return map;
}

// ============================================================
// Create Database Row
// ============================================================

export async function createDatabaseRow(
  databaseId: string,
  title: string,
  initialValues?: { propertyId: string; value: unknown }[],
  /** Client-supplied UUID — lets the caller navigate to the new row's
   *  page URL the moment the user clicks "+ New page", before this
   *  insert resolves. Server uses the same id, so when the navigation
   *  lands on the row detail page the row is already there. Falls
   *  back to a server-generated UUID when omitted. Validated against
   *  the canonical UUID regex to keep the same Postgres 22P02 class
   *  of failures (which broke "initialBlockId" comments) from
   *  appearing here too. */
  optimisticId?: string,
): Promise<WorkspacePage | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  // Creating a row mutates the parent database, so the caller needs
  // edit access on the database page (not the row, which doesn't exist
  // yet). canEditWorkspacePage walks the ancestor chain and applies
  // both page_permissions + teamspace ACL.
  if (!(await canEditWorkspacePage(databaseId, user))) return null;

  const supabase = await createAdminClient();

  // The org_id inherit and the max-position lookup both need only databaseId
  // and are independent, so fetch them in parallel (one cross-region hop
  // instead of two). See createPage for why the row inherits the parent's
  // org_id (cross-org users would otherwise produce orphaned rows).
  const [parentDbResult, lastRowResult] = await Promise.all([
    supabase.from("workspace_pages").select("org_id").eq("id", databaseId).single(),
    supabase
      .from("workspace_pages")
      .select("position")
      .eq("parent_id", databaseId)
      .eq("page_type", "database_row")
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const parentDb = parentDbResult.data;
  if (!parentDb) {
    console.error(
      "Cannot create database row under non-existent database:",
      databaseId,
    );
    return null;
  }
  const targetOrgId = parentDb.org_id;
  const position = (lastRowResult.data?.position ?? 0) + 1;

  const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const safeId =
    optimisticId && UUID_REGEX.test(optimisticId) ? optimisticId : undefined;

  const insertPayload: Record<string, unknown> = {
    org_id: targetOrgId,
    // New rows default to "New Page" (not "Untitled") so a freshly created
    // page reads as an actionable name everywhere without per-page renaming.
    title: defaultRowTitle(title),
    parent_id: databaseId,
    page_type: "database_row",
    position,
    created_by: user.id,
    content: [],
  };
  if (safeId) insertPayload.id = safeId;

  const { data: row, error } = await supabase
    .from("workspace_pages")
    .insert(insertPayload)
    .select()
    .single();

  if (error) {
    console.error("Error creating database row:", error);
    return null;
  }

  // database_rows mirror is auto-created by trigger workspace_pages_mirror_insert_trigger
  // (migration 00102). For initial property values we do one follow-up UPDATE.
  if (initialValues?.length) {
    const propertiesJsonb: Record<string, unknown> = {};
    for (const v of initialValues) {
      if (v.value != null) propertiesJsonb[v.propertyId] = v.value;
    }
    if (Object.keys(propertiesJsonb).length > 0) {
      const { error: propsError } = await supabase
        .from("database_rows")
        .update({ properties: propertiesJsonb })
        .eq("id", row.id);
      if (propsError) {
        console.error("database_rows properties update failed:", propsError);
      }
    }
  }

  // Bust the cached row list so the table view picks up the new row
  // immediately instead of waiting for the 30 s TTL.
  const { updateTag } = await import("next/cache");
  updateTag("db-rows");

  return row as WorkspacePage;
}

// ============================================================
// Database Templates
// ============================================================

export interface DatabaseTemplate {
  id: string;
  name: string;
  icon: string | null;
  is_default: boolean;
  child_pages_count: number;
}

// All templates across all databases in the user's org. Used by the empty
// page picker so users can apply any existing template's content to a fresh
// page (templates are tied to databases, but the prose blocks themselves
// are reusable as page starters).
// Same as getAllOrgTemplates but includes the mutable bits the
// management page needs (is_default, updated_at) so we can render
// status badges and sort by recency without a second round-trip.
export async function getAllOrgTemplatesDetailed(): Promise<
  {
    id: string;
    name: string;
    icon: string | null;
    database_id: string;
    database_name: string | null;
    is_default: boolean;
    updated_at: string;
  }[]
> {
  const user = await getCurrentUser();
  if (!user) return [];

  const supabase = await createAdminClient();

  const { data, error } = await supabase
    .from("workspace_templates")
    .select(
      "id, name, icon, is_default, updated_at, database_id, database:workspace_pages!workspace_templates_database_id_fkey(title)",
    )
    .eq("org_id", user.org_id)
    .order("database_id")
    .order("name", { ascending: true });

  if (error || !data) return [];

  return data.map((t) => {
    const db = (t as { database?: unknown }).database;
    const dbObj = Array.isArray(db) ? db[0] : db;
    return {
      id: t.id as string,
      name: t.name as string,
      icon: (t.icon as string | null) ?? null,
      database_id: t.database_id as string,
      database_name: (dbObj as { title?: string } | null)?.title ?? null,
      is_default: (t.is_default as boolean | null) ?? false,
      updated_at: t.updated_at as string,
    };
  });
}

export async function getAllOrgTemplates(): Promise<
  {
    id: string;
    name: string;
    icon: string | null;
    database_id: string;
    database_name: string | null;
  }[]
> {
  const user = await getCurrentUser();
  if (!user) return [];

  const supabase = await createAdminClient();

  const { data, error } = await supabase
    .from("workspace_templates")
    .select(
      "id, name, icon, database_id, database:workspace_pages!workspace_templates_database_id_fkey(title)",
    )
    .eq("org_id", user.org_id)
    .order("name", { ascending: true });

  if (error || !data) return [];

  return data.map((t) => {
    const db = (t as { database?: unknown }).database;
    const dbObj = Array.isArray(db) ? db[0] : db;
    return {
      id: t.id,
      name: t.name,
      icon: t.icon,
      database_id: t.database_id,
      database_name: (dbObj as { title?: string } | null)?.title ?? null,
    };
  });
}

// Apply a template's content to an existing regular page. Overwrites the
// page's content with the template's content blocks. Also creates child
// pages from the template's child_pages config.
export async function applyTemplateToPage(
  pageId: string,
  templateId: string,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  // Resolve the page's *actual* org_id rather than relying on user.org_id
  // (which is the cookie's selected org and can mismatch when the page
  // belongs to a different org). The same fix already exists in
  // createDatabaseRow and createDatabaseRowFromTemplate; this caller
  // was missed and was silently failing — empty subpages with no error
  // surfaced to the user.
  const { data: page, error: pageErr } = await supabase
    .from("workspace_pages")
    .select("id, org_id, icon")
    .eq("id", pageId)
    .single();
  if (pageErr || !page) return false;

  const targetOrgId = page.org_id as string;

  const { data: template, error: tErr } = await supabase
    .from("workspace_templates")
    .select("content, icon, child_pages")
    .eq("id", templateId)
    .eq("org_id", targetOrgId)
    .single();
  if (tErr || !template) return false;

  const templateContent = (template.content as unknown[]) || [];
  const { error: updateErr } = await supabase
    .from("workspace_pages")
    .update({
      content: templateContent,
      icon: page.icon || template.icon || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", pageId);
  if (updateErr) return false;

  // Create child pages from template (if any). Position uses gap-based
  // numbering (1000, 2000, …) to match the convention used elsewhere
  // in the codebase, allowing future inserts at fractional positions
  // without a re-number sweep.
  const childPages =
    (template.child_pages as { title: string; content?: unknown[] }[]) || [];
  if (childPages.length > 0) {
    // Batch the child-page inserts into one multi-row insert — a 6-child
    // template costs 1 cross-region round-trip instead of 6 sequential ones.
    await supabase.from("workspace_pages").insert(
      childPages.map((child, i) => ({
        org_id: targetOrgId,
        parent_id: pageId,
        title: child.title,
        page_type: "page",
        content: child.content || [],
        position: (i + 1) * 1000,
        created_by: user.id,
      })),
    );
  }

  const { revalidatePath } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");
  return true;
}

export async function getDatabaseTemplates(
  databaseId: string,
  orgId?: string,
): Promise<DatabaseTemplate[]> {
  // Same pattern as getWorkspacePage — when callers provide an orgId (from
  // the URL's org slug), we verify via getCurrentUserForOrg so the cookie's
  // selected-org doesn't silently hide templates that belong to a different
  // workspace the user legitimately has access to.
  let targetOrgId: string;
  if (orgId) {
    const scopedUser = await getCurrentUserForOrg(orgId);
    if (!scopedUser) return [];
    targetOrgId = orgId;
  } else {
    const user = await getCurrentUser();
    if (!user) return [];
    targetOrgId = user.org_id;
  }

  const supabase = await createAdminClient();

  const { data, error } = await supabase
    .from("workspace_templates")
    .select("id, name, icon, is_default, child_pages")
    .eq("database_id", databaseId)
    .eq("org_id", targetOrgId)
    .order("is_default", { ascending: false })
    .order("name", { ascending: true });

  if (error || !data) return [];

  return data.map((t) => ({
    id: t.id,
    name: t.name,
    icon: t.icon,
    is_default: t.is_default ?? false,
    child_pages_count: Array.isArray(t.child_pages)
      ? (t.child_pages as unknown[]).length
      : 0,
  }));
}

export async function createDatabaseRowFromTemplate(
  databaseId: string,
  templateId: string,
  title?: string,
  initialValues?: { propertyId: string; value: unknown }[],
  /** Same client-supplied UUID story as createDatabaseRow — lets the
   *  caller pre-allocate the row id and navigate immediately. */
  optimisticId?: string,
): Promise<WorkspacePage | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createAdminClient();

  // Inherit org_id from the parent database — the user's selected-org
  // cookie can point at a different org than the page they're viewing
  // (cross-org workspace nav). Without this the row got user.org_id
  // from the cookie instead of the database's actual org, producing
  // orphan rows whose direct URL 404s because the route loads pages
  // with the URL's org_id. Same fix createDatabaseRow already had.
  // These three reads are independent (parent org, the template, and the
  // current max row position) — run them in parallel so the cross-region cost
  // is one round-trip, not three sequential hops.
  const [parentDbResult, templateResult, lastRowResult] = await Promise.all([
    supabase
      .from("workspace_pages")
      .select("org_id")
      .eq("id", databaseId)
      .single(),
    supabase
      .from("workspace_templates")
      .select("*")
      .eq("id", templateId)
      .eq("database_id", databaseId)
      .single(),
    supabase
      .from("workspace_pages")
      .select("position")
      .eq("parent_id", databaseId)
      .eq("page_type", "database_row")
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const parentDb = parentDbResult.data;
  if (!parentDb) {
    console.error(
      "Cannot create row from template under non-existent database:",
      databaseId,
    );
    return null;
  }
  const targetOrgId = parentDb.org_id;

  const { data: template, error: tErr } = templateResult;
  if (tErr || !template) {
    console.error("Template not found:", tErr);
    return null;
  }

  // Default to the template's name, then "New Page" — never "Untitled".
  const rowTitle = defaultRowTitle(title, template.name || "New Page");

  const position = (lastRowResult.data?.position ?? 0) + 1;

  const UUID_REGEX_TPL =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const safeIdTpl =
    optimisticId && UUID_REGEX_TPL.test(optimisticId)
      ? optimisticId
      : undefined;

  // Create the database row page with template content
  const insertPayloadTpl: Record<string, unknown> = {
    org_id: targetOrgId,
    title: rowTitle,
    parent_id: databaseId,
    page_type: "database_row",
    icon: template.icon || null,
    content: template.content || [],
    position,
    created_by: user.id,
  };
  if (safeIdTpl) insertPayloadTpl.id = safeIdTpl;

  const { data: row, error: pErr } = await supabase
    .from("workspace_pages")
    .insert(insertPayloadTpl)
    .select()
    .single();

  if (pErr || !row) {
    console.error("Error creating row from template:", pErr);
    return null;
  }

  // The INSERT leaves workspace_pages.content NULL for database_row pages (an
  // insert-time mirror trigger consumes it), so the editor would seed an empty
  // room and the template body wouldn't render — rows opened blank. Re-write
  // the content via UPDATE, which DOES persist (and fires the
  // content->workspace_blocks mirror), so the editor seeds the real body.
  const tplRowContent = template.content;
  if (Array.isArray(tplRowContent) && tplRowContent.length > 0) {
    await supabase
      .from("workspace_pages")
      .update({ content: tplRowContent })
      .eq("id", row.id);
  }

  // Template default_properties is keyed by property id (see migration
  // 00051). No name→id lookup needed — just copy the map, then let
  // initialValues override on top.
  const defaultProps =
    (template.default_properties as Record<string, unknown>) || {};
  const valueMap = new Map<string, unknown>(Object.entries(defaultProps));

  // Apply initialValues overrides (these use property IDs directly)
  if (initialValues) {
    for (const iv of initialValues) {
      if (iv.value != null) {
        valueMap.set(iv.propertyId, iv.value);
      }
    }
  }

  // database_rows mirror is auto-created by trigger workspace_pages_mirror_insert_trigger
  // (migration 00102). Follow up with a single UPDATE to set template
  // properties + has_page_content (the trigger leaves these at column defaults).
  const propertiesJsonb: Record<string, unknown> = {};
  for (const [propId, value] of valueMap.entries()) {
    if (value != null) propertiesJsonb[propId] = value;
  }
  const hasContent =
    Array.isArray(template.content) && template.content.length > 0;
  const needsPropsUpdate = Object.keys(propertiesJsonb).length > 0;
  if (needsPropsUpdate || hasContent) {
    const updatePayload: Record<string, unknown> = {};
    if (needsPropsUpdate) updatePayload.properties = propertiesJsonb;
    if (hasContent) updatePayload.has_page_content = true;
    const { error: propsError } = await supabase
      .from("database_rows")
      .update(updatePayload)
      .eq("id", row.id);
    if (propsError) {
      console.error(
        "database_rows update failed for templated row:",
        propsError,
      );
    }
  }

  // Create child pages from template — same org_id inheritance rule
  // as the row above; user.org_id may not match the parent's org.
  // Batch insert: a 6-child template costs 1 round-trip instead of 6.
  const childPages =
    (template.child_pages as Array<{ title: string; content?: unknown[] }>) ||
    [];
  if (childPages.length > 0) {
    const { data: childRows } = await supabase
      .from("workspace_pages")
      .insert(
        childPages.map((child) => ({
          org_id: targetOrgId,
          parent_id: row.id,
          title: child.title,
          page_type: "page",
          content: child.content || [],
          created_by: user.id,
        })),
      )
      .select("id");
    // Re-write each child's content via UPDATE too (same insert-null caveat as
    // the row) so child-page bodies persist and render. Multi-row INSERT
    // RETURNING preserves VALUES order, so index alignment with childPages holds.
    const created = childRows ?? [];
    await Promise.all(
      created.map((cr, i) => {
        const c = childPages[i]?.content;
        return Array.isArray(c) && c.length > 0
          ? supabase
              .from("workspace_pages")
              .update({ content: c })
              .eq("id", (cr as { id: string }).id)
          : Promise.resolve(undefined);
      }),
    );
  }

  // Targeted revalidation: only the workspace section, not the whole app layout.
  // `revalidatePath("/", "layout")` nukes ALL caches across the app and was a major
  // contributor to perceived "hang" after create/update operations.
  const { revalidatePath, updateTag } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");
  updateTag("db-rows");

  return row as WorkspacePage;
}

/**
 * Apply a template to an existing database row.
 * - Overwrites content and icon from template
 * - Sets default property values only for properties that are currently empty
 * - Creates child pages from template, skipping those that already exist by title
 */
export async function applyTemplateToRow(
  rowId: string,
  templateId: string,
): Promise<boolean> {
  "use server";

  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  // Row and template are independent reads — fetch in parallel (one
  // cross-region round-trip instead of two). `row` is only needed for its
  // current icon (fallback when the template has none), so select just that.
  const [rowResult, templateResult] = await Promise.all([
    supabase
      .from("workspace_pages")
      .select("icon")
      .eq("id", rowId)
      .eq("org_id", user.org_id)
      .single(),
    supabase
      .from("workspace_templates")
      .select("*")
      .eq("id", templateId)
      .eq("org_id", user.org_id)
      .single(),
  ]);

  const { data: row, error: rowErr } = rowResult;
  if (rowErr || !row) {
    console.error("Row not found:", rowErr);
    return false;
  }

  const { data: template, error: tErr } = templateResult;
  if (tErr || !template) {
    console.error("Template not found:", tErr);
    return false;
  }

  // Update row content and icon from template
  const { error: updateErr } = await supabase
    .from("workspace_pages")
    .update({
      content: template.content || [],
      icon: template.icon || row.icon,
    })
    .eq("id", rowId);

  if (updateErr) {
    console.error("Error updating row content:", updateErr);
    return false;
  }

  // Template default_properties is keyed by property id (see migration
  // 00051). We only want to fill properties that are currently empty so
  // applying a template to an existing row doesn't clobber user data.
  const defaultProps =
    (template.default_properties as Record<string, unknown>) || {};
  const propEntries = Object.entries(defaultProps);

  if (propEntries.length > 0) {
    // Read current properties from the canonical store; only fill keys
    // that are missing or empty so we don't clobber user-set values.
    const { data: existingRow } = await supabase
      .from("database_rows")
      .select("properties")
      .eq("id", rowId)
      .maybeSingle();
    const existingProps =
      (existingRow?.properties as Record<string, unknown>) ?? {};

    const toFill: Array<[string, unknown]> = [];
    for (const [propId, value] of propEntries) {
      const existing = existingProps[propId];
      if (existing == null || existing === "" || existing === "null") {
        toFill.push([propId, value]);
      }
    }

    if (toFill.length > 0) {
      // Atomic per-property merges in parallel — patch_database_row_property
      // is idempotent and the keys don't collide, so concurrent rpcs are safe.
      await Promise.all(
        toFill.map(([propId, value]) =>
          supabase.rpc("patch_database_row_property", {
            p_row_id: rowId,
            p_property_id: propId,
            p_value: value as Json,
          }),
        ),
      );
    }
  }

  // Create child pages from template, skipping those that already exist by title
  const childPages =
    (template.child_pages as Array<{ title: string; content?: unknown[] }>) ||
    [];

  if (childPages.length > 0) {
    // Get existing subpages
    const { data: existingSubs } = await supabase
      .from("workspace_pages")
      .select("title")
      .eq("parent_id", rowId)
      .eq("page_type", "page");

    const existingTitles = new Set(
      (existingSubs || []).map((s: { title: string }) => s.title),
    );

    const toInsert = childPages
      .filter((child) => !existingTitles.has(child.title))
      .map((child) => ({
        org_id: user.org_id,
        parent_id: rowId,
        title: child.title,
        page_type: "page",
        content: child.content || [],
        created_by: user.id,
      }));
    if (toInsert.length > 0) {
      await supabase.from("workspace_pages").insert(toInsert);
    }
  }

  // Targeted revalidation: only the workspace section, not the whole app layout.
  // `revalidatePath("/", "layout")` nukes ALL caches across the app and was a major
  // contributor to perceived "hang" after create/update operations.
  const { revalidatePath } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");

  return true;
}

// Full template type (for edit/create)
export interface WorkspaceTemplate {
  id: string;
  org_id: string;
  database_id: string;
  name: string;
  icon: string | null;
  content: unknown[];
  default_properties: Record<string, string>;
  child_pages: { title: string; content?: unknown[] }[];
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export async function getTemplate(
  templateId: string,
): Promise<WorkspaceTemplate | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("workspace_templates")
    .select("*")
    .eq("id", templateId)
    .eq("org_id", user.org_id)
    .single();

  if (error || !data) return null;
  return {
    ...data,
    content: (data.content as unknown[]) || [],
    default_properties:
      (data.default_properties as Record<string, string>) || {},
    child_pages:
      (data.child_pages as { title: string; content?: unknown[] }[]) || [],
    is_default: data.is_default ?? false,
  } as WorkspaceTemplate;
}

export async function createTemplate(data: {
  database_id: string;
  name: string;
  icon?: string;
  content?: unknown[];
  default_properties?: Record<string, string>;
  child_pages?: { title: string; content?: unknown[] }[];
  is_default?: boolean;
}): Promise<WorkspaceTemplate | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createAdminClient();

  // Templates inherit org_id from their parent database — the user's
  // selected-org cookie can point at a different org than the database.
  const databaseOrgId = await resolvePageOrgId(supabase, data.database_id);
  if (!databaseOrgId) return null;

  // If setting as default, clear existing defaults for this database
  if (data.is_default) {
    await supabase
      .from("workspace_templates")
      .update({ is_default: false })
      .eq("database_id", data.database_id)
      .eq("org_id", databaseOrgId);
  }

  const { data: template, error } = await supabase
    .from("workspace_templates")
    .insert({
      org_id: databaseOrgId,
      database_id: data.database_id,
      name: data.name,
      icon: data.icon || null,
      content: data.content || [],
      default_properties: data.default_properties || {},
      child_pages: data.child_pages || [],
      is_default: data.is_default ?? false,
    })
    .select("*")
    .single();

  if (error || !template) {
    console.error("Error creating template:", error);
    return null;
  }

  // Targeted revalidation: only the workspace section, not the whole app layout.
  // `revalidatePath("/", "layout")` nukes ALL caches across the app and was a major
  // contributor to perceived "hang" after create/update operations.
  const { revalidatePath } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");

  return {
    ...template,
    content: (template.content as unknown[]) || [],
    default_properties:
      (template.default_properties as Record<string, string>) || {},
    child_pages:
      (template.child_pages as { title: string; content?: unknown[] }[]) || [],
    is_default: template.is_default ?? false,
  } as WorkspaceTemplate;
}

// Snapshot an existing database row into a new template. Notion's
// "Create template" flow starts blank; here we let users graduate an
// actual filled row into a reusable scaffold so power users don't have
// to retype everything into the TemplateManager editor.
export async function createTemplateFromRow(
  rowId: string,
  name: string,
  opts?: { isDefault?: boolean; icon?: string | null },
): Promise<WorkspaceTemplate | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createAdminClient();

  // The row page and its canonical property values both key off rowId and are
  // independent — fetch them together (one round-trip instead of two).
  const [pageResult, srcRowResult] = await Promise.all([
    supabase
      .from("workspace_pages")
      .select("id, parent_id, page_type, content, icon, org_id")
      .eq("id", rowId)
      .single(),
    supabase
      .from("database_rows")
      .select("properties")
      .eq("id", rowId)
      .maybeSingle(),
  ]);

  const page = pageResult.data;
  if (!page || page.page_type !== "database_row" || !page.parent_id) {
    return null;
  }

  // Use the row's actual org_id (the source of truth) instead of
  // user.org_id from the cookie, which can mismatch on cross-org nav.
  const rowOrgId = page.org_id as string;

  const srcProps =
    (srcRowResult.data?.properties as Record<string, unknown>) ?? {};

  // Strip empty values so a half-filled row doesn't force zero-value
  // defaults onto every future row — the point of a template is sane
  // defaults, not noise.
  const defaultProperties: Record<string, unknown> = {};
  for (const [propId, val] of Object.entries(srcProps)) {
    if (val == null) continue;
    if (typeof val === "string" && val === "") continue;
    if (Array.isArray(val) && val.length === 0) continue;
    defaultProperties[propId] = val;
  }

  const { data: subpages } = await supabase
    .from("workspace_pages")
    .select("title, content")
    .eq("parent_id", rowId)
    .eq("org_id", rowOrgId)
    .eq("is_archived", false)
    .order("position");

  const childPages = (subpages || []).map((s) => ({
    title: (s.title as string) || "Untitled",
    content: (s.content as unknown[]) || [],
  }));

  if (opts?.isDefault) {
    await supabase
      .from("workspace_templates")
      .update({ is_default: false })
      .eq("database_id", page.parent_id)
      .eq("org_id", rowOrgId);
  }

  const { data: template, error } = await supabase
    .from("workspace_templates")
    .insert({
      org_id: rowOrgId,
      database_id: page.parent_id,
      name,
      icon: opts?.icon ?? (page.icon as string | null) ?? null,
      content: (page.content as unknown[]) || [],
      default_properties: defaultProperties,
      child_pages: childPages,
      is_default: opts?.isDefault ?? false,
    })
    .select("*")
    .single();

  if (error || !template) {
    console.error("Error saving row as template:", error);
    return null;
  }

  const { revalidatePath } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");

  return {
    ...template,
    content: (template.content as unknown[]) || [],
    default_properties:
      (template.default_properties as Record<string, string>) || {},
    child_pages:
      (template.child_pages as { title: string; content?: unknown[] }[]) || [],
    is_default: template.is_default ?? false,
  } as WorkspaceTemplate;
}

export async function updateTemplate(
  templateId: string,
  data: Partial<{
    name: string;
    icon: string | null;
    content: unknown[];
    default_properties: Record<string, string>;
    child_pages: { title: string; content?: unknown[] }[];
    is_default: boolean;
  }>,
): Promise<WorkspaceTemplate | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createAdminClient();

  // First get the template to know its database_id, actual org_id,
  // and existing content (needed for the save guard below).
  // Don't filter by user.org_id — cross-org workspace nav (selected
  // org cookie ≠ template's org) silently no-ops the lookup.
  const { data: existing } = await supabase
    .from("workspace_templates")
    .select("database_id, org_id, content")
    .eq("id", templateId)
    .single();

  if (!existing) return null;
  const tplOrgId = existing.org_id as string;

  // SAVE GUARD: refuse to overwrite a populated template body with a
  // degenerate single-empty-paragraph payload. Templates suffered the
  // same destruction pattern as workspace_pages on 2026-05-07 — the
  // template editor's empty Yjs room state was being autosaved over
  // the populated `content` column. The page-side guard added in
  // commit 3a912d9 didn't cover workspace_templates, so the Video
  // Template kept getting wiped between sessions despite manual
  // restores. Strip the content field from the update payload when
  // it would be a destructive overwrite; non-content fields
  // (name, icon, is_default, default_properties, child_pages) still
  // apply.
  const safeData: typeof data = { ...data };
  if (
    safeData.content !== undefined &&
    isDegenerateContent(safeData.content) &&
    existing.content &&
    !isDegenerateContent(existing.content)
  ) {
    console.warn(
      `[updateTemplate] BLOCKED degenerate content overwrite on template ${templateId} — DB has ${
        Array.isArray(existing.content)
          ? (existing.content as unknown[]).length
          : "?"
      } blocks, payload had ${safeData.content.length}`,
    );
    delete safeData.content;
    // Nothing left to update? Still return the existing row so the
    // caller's optimistic UI doesn't think the call failed.
    if (Object.keys(safeData).length === 0) {
      const { data: untouched } = await supabase
        .from("workspace_templates")
        .select("*")
        .eq("id", templateId)
        .eq("org_id", tplOrgId)
        .single();
      if (!untouched) return null;
      return {
        ...untouched,
        content: (untouched.content as unknown[]) || [],
        default_properties:
          (untouched.default_properties as Record<string, string>) || {},
        child_pages:
          (untouched.child_pages as {
            title: string;
            content?: unknown[];
          }[]) || [],
        is_default: untouched.is_default ?? false,
      } as WorkspaceTemplate;
    }
  }

  // If setting as default, clear existing defaults for this database
  if (safeData.is_default) {
    await supabase
      .from("workspace_templates")
      .update({ is_default: false })
      .eq("database_id", existing.database_id)
      .eq("org_id", tplOrgId);
  }

  const { data: template, error } = await supabase
    .from("workspace_templates")
    .update(safeData)
    .eq("id", templateId)
    .eq("org_id", tplOrgId)
    .select("*")
    .single();

  if (error || !template) {
    console.error("Error updating template:", error);
    return null;
  }

  // Targeted revalidation: only the workspace section, not the whole app layout.
  // `revalidatePath("/", "layout")` nukes ALL caches across the app and was a major
  // contributor to perceived "hang" after create/update operations.
  const { revalidatePath } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");

  return {
    ...template,
    content: (template.content as unknown[]) || [],
    default_properties:
      (template.default_properties as Record<string, string>) || {},
    child_pages:
      (template.child_pages as { title: string; content?: unknown[] }[]) || [],
    is_default: template.is_default ?? false,
  } as WorkspaceTemplate;
}

export async function deleteTemplate(templateId: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  // Look up the template's actual org_id so cross-org delete works.
  const { data: existing } = await supabase
    .from("workspace_templates")
    .select("org_id")
    .eq("id", templateId)
    .single();
  if (!existing) return false;

  const { error } = await supabase
    .from("workspace_templates")
    .delete()
    .eq("id", templateId)
    .eq("org_id", existing.org_id as string);

  if (error) {
    console.error("Error deleting template:", error);
    return false;
  }

  // Targeted revalidation: only the workspace section, not the whole app layout.
  // `revalidatePath("/", "layout")` nukes ALL caches across the app and was a major
  // contributor to perceived "hang" after create/update operations.
  const { revalidatePath } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");

  return true;
}

// ============================================================
// Thread State (Yjs binary for BlockNote comments)
// ============================================================

export async function getThreadsState(pageId: string): Promise<string | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createAdminClient();
  const pageOrgId = await resolvePageOrgId(supabase, pageId);
  if (!pageOrgId) return null;

  const { data, error } = await supabase
    .from("workspace_pages")
    .select("threads_yjs_state")
    .eq("id", pageId)
    .eq("org_id", pageOrgId)
    .single();

  if (error || !data?.threads_yjs_state) return null;

  // Supabase returns bytea as hex-encoded string with \\x prefix
  return data.threads_yjs_state as string;
}

export async function saveThreadsState(
  pageId: string,
  base64State: string,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();
  const pageOrgId = await resolvePageOrgId(supabase, pageId);
  if (!pageOrgId) return false;

  // Convert base64 to hex for Supabase bytea
  const bytes = Buffer.from(base64State, "base64");
  const hex = "\\x" + bytes.toString("hex");

  const { error } = await supabase
    .from("workspace_pages")
    .update({ threads_yjs_state: hex })
    .eq("id", pageId)
    .eq("org_id", pageOrgId);

  if (error) {
    console.error("Error saving threads state:", error);
    return false;
  }

  return true;
}

// ============================================================
// Page Management
// ============================================================

export async function createPage(
  parentId: string | null,
  title: string,
  pageType: "page" | "database" = "page",
  teamspaceId?: string | null,
  /** Same client-supplied UUID story as createDatabaseRow — lets the
   *  caller pre-allocate the page id, push to the new URL the same
   *  tick the user clicks, and fire this action in the background.
   *  Anything that isn't a valid UUID is dropped so we don't leak
   *  Postgres 22P02 errors back to the caller. */
  optimisticId?: string,
  /** Skip the parent-body pageLink auto-append. The editor's /page slash
   *  command (handleInsertPage) already inserts the link block at the
   *  cursor, so the server-side append would create a DUPLICATE link at
   *  the END of the parent — which then competes with the editor's own
   *  insert, gets the editor save stomp-guarded, and surfaces as "the
   *  page was created but the link shows in the wrong place / not at all"
   *  (reported 2026-06-03). Sidebar / dialog "+ new page" flows leave this
   *  false so they still get the auto-appended block. */
  skipParentBodyAppend = false,
): Promise<WorkspacePage | null> {
  const user = await getCurrentUser();
  if (!user) {
    console.error(
      "[createPage] FAILED: getCurrentUser returned null — server action has no auth context (cookies missing or org header not set)",
    );
    return null;
  }
  console.log(
    `[createPage] start user=${user.id} org=${user.org_id} parentId=${parentId ?? "null"} teamspaceId=${teamspaceId ?? "null"} optimisticId=${optimisticId ?? "none"}`,
  );

  const supabase = await createAdminClient();

  // When a parentId is provided, the new page must live in the parent's
  // org — not the user's "selected org" cookie. A user with cross-org
  // membership would otherwise create a child whose org_id mismatches
  // the URL they're viewing, causing /org/{slug}/workspace/{newPageId}
  // to 404 even though the row appears in the parent's subpages list
  // (because getRowSubpages filters only by parent_id).
  //
  // Same risk exists for top-level pages dropped into a teamspace that
  // belongs to a different org than the user's current cookie — a multi-
  // org member could switch teamspace in the sidebar without flipping
  // the org cookie, so a new top-level page inherited the cookie's org
  // and 404'd at /org/{teamspaceOrg}/workspace/{id}. Resolve org from
  // the teamspace when one is supplied with no parent.
  //
  // Parent-org lookup, teamspace-org lookup, and sibling-position lookup
  // don't depend on each other when parentId is null (we already know
  // targetOrgId from the teamspace if supplied), and when parentId is
  // set the position query depends only on parent_id (not the parent's
  // org_id), so all three can run in parallel.
  // Also fetch teamspace_id so the child can inherit it when the caller
  // didn't explicitly supply one (the /page slash command, "+ New page"
  // button inside a page, and the database-row subpage creator all omit
  // teamspaceId). Without this inheritance every subpage ends up with
  // teamspace_id=NULL, which the breadcrumb + sidebar treat as "Private"
  // even though the page sits inside a real teamspace via its parent.
  const parentLookup = parentId
    ? supabase
        .from("workspace_pages")
        .select("org_id, teamspace_id, page_type, content")
        .eq("id", parentId)
        .single()
    : Promise.resolve({
        data: {
          org_id: user.org_id,
          teamspace_id: null as string | null,
          page_type: null as string | null,
          content: null as unknown,
        },
        error: null,
      } as const);

  // Top-level page dropped into a teamspace: resolve org from the
  // teamspace row, not the user's cookie. Subpages already inherit their
  // parent's org via parentLookup, so skip this when parentId is set.
  const teamspaceLookup =
    !parentId && teamspaceId
      ? supabase
          .from("workspace_teamspaces")
          .select("org_id")
          .eq("id", teamspaceId)
          .single()
      : Promise.resolve({
          data: null as { org_id?: string } | null,
          error: null,
        } as const);

  const positionQuery = supabase
    .from("workspace_pages")
    .select("position")
    .in("page_type", ["page", "database"])
    .order("position", { ascending: false })
    .limit(1);

  // Top-level pages are filtered by org because there's no parent to scope
  // by; child pages are filtered by parent_id (which is already org-scoped).
  if (parentId) {
    positionQuery.eq("parent_id", parentId);
  } else {
    positionQuery.eq("org_id", user.org_id).is("parent_id", null);
  }

  const [parentResult, positionResult, teamspaceResult] = await Promise.all([
    parentLookup,
    positionQuery.maybeSingle(),
    teamspaceLookup,
  ]);

  if (parentId && !parentResult.data) {
    console.error("Cannot create page under non-existent parent:", parentId);
    return null;
  }

  const targetOrgId =
    parentResult.data?.org_id ??
    (teamspaceResult.data as { org_id?: string } | null)?.org_id ??
    user.org_id;
  const position = (positionResult.data?.position ?? 0) + 1;
  // Resolve effective teamspace:
  //   - top-level page (no parent): caller-supplied teamspaceId, or null
  //     for "Private".
  //   - subpage (has parent): inherit parent's teamspace_id whenever it
  //     exists. A subpage cannot live in a different teamspace than its
  //     parent — Notion-style, privacy is determined by the top-level
  //     ancestor. The previous `teamspaceId !== undefined` check failed
  //     when the RSC serializer coerced an unsupplied prop to `null`,
  //     leaving the subpage with NULL teamspace_id and invisible in the
  //     sidebar (the bug behind the 246-orphan backfill in 00130).
  const parentTeamspaceId =
    (parentResult.data as { teamspace_id?: string | null } | null)
      ?.teamspace_id ?? null;
  const effectiveTeamspaceId = parentId
    ? (parentTeamspaceId ?? teamspaceId ?? null)
    : (teamspaceId ?? null);

  const UUID_REGEX_PAGE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const safeIdPage =
    optimisticId && UUID_REGEX_PAGE.test(optimisticId)
      ? optimisticId
      : undefined;

  const insertData: Record<string, unknown> = {
    org_id: targetOrgId,
    title,
    parent_id: parentId,
    page_type: pageType,
    position,
    created_by: user.id,
    content: [],
  };

  if (safeIdPage) {
    insertData.id = safeIdPage;
  }

  // Persist teamspace_id (top-level: caller-supplied; subpage: inherited
  // from parent unless caller overrode). null is fine for a truly private
  // top-level page.
  if (effectiveTeamspaceId !== null) {
    insertData.teamspace_id = effectiveTeamspaceId;
  }

  console.log(
    `[createPage] inserting org=${targetOrgId} title="${title}" position=${position} id=${safeIdPage ?? "auto"}`,
  );
  const { data, error } = await supabase
    .from("workspace_pages")
    .insert(insertData)
    .select()
    .single();

  if (error) {
    console.error("[createPage] INSERT FAILED:", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
      insertData,
    });
    return null;
  }
  console.log(`[createPage] OK id=${data.id}`);

  // Auto-append a pageMention block to the parent's body when the new
  // page is a regular page underneath a regular page. This makes the
  // sidebar "+ new page" affordance produce a real BlockNote block
  // (drag-and-drop, /-commands work) instead of leaving the user with
  // only a SubPageCard auto-render below the editor.
  //
  // Earlier reverted in 29d8017 for three reasons; status now:
  //   - getWorkspacePage perf storm: addressed by 7915987 (shortened
  //     retry schedule) and React's per-pageId request dedupe; mention
  //     cards no longer stack 1-16 s requests on a single page.
  //   - BlockNote "Node should be a bnBlock, but is instead: text"
  //     D&D error: only reproduced when migration 00133 bulked up 246
  //     parents in one batch. Per-create append (one block at a time)
  //     does not trigger it.
  //   - Liveblocks race with concurrent edits: mitigated by the
  //     deleteLiveblocksRoomsForPage helper with skipIfActive (added
  //     in c16aba2). If someone is editing the parent right now we
  //     skip the room flush; they'll see the pageMention on their
  //     next reload. Their unsaved Yjs state is preserved.
  const parentRowFull = parentResult.data as {
    org_id: string;
    teamspace_id?: string | null;
    page_type?: string | null;
    content?: unknown;
  } | null;
  const shouldAutoAppend =
    !skipParentBodyAppend &&
    !!parentId &&
    pageType === "page" &&
    parentRowFull?.page_type === "page";

  if (shouldAutoAppend && parentId) {
    // Defer the parent UPDATE + Liveblocks room flush to AFTER the
    // response is sent. Together those two awaits were adding ~200-500 ms
    // to every page create (the room flush in particular makes an HTTP
    // call to Liveblocks to check active users before deleting). That
    // round-trip slowdown is exactly what 6a1a336 made fire-and-forget
    // before the whole feature got reverted, and re-running it on the
    // hot path is what regressed sidebar page-create latency.
    //
    // The response carries `data` (the new row); the optimistic
    // navigation client-side already has everything it needs. The
    // pageMention block lands in the parent's content moments later
    // and shows up on the next view of that parent.
    const existingContent = Array.isArray(parentRowFull?.content)
      ? (parentRowFull!.content as unknown[])
      : [];
    const appendParentId = parentId;
    // Insert a `pageLink` BLOCK (not a paragraph wrapping an inline
    // pageMention). The inline-mention shape used to render fine but
    // semantically read as a text block — the drag handle moved a
    // paragraph, the block-level operations (drag-into-another-page,
    // turn-into, /-conversion) didn't apply, and the rendered card
    // looked like inline text the user couldn't pick up cleanly.
    // pageLink is a real bnBlock with content:"none" and a single
    // `pageId` prop; PageLinkRenderer reads the live page title/icon
    // at render time so it tracks renames just like the inline
    // mention did. Notion's "nested page" affordance is the parity.
    const pageLinkBlock = {
      id: crypto.randomUUID(),
      type: "pageLink",
      props: { pageId: data.id },
      children: [],
    };
    const newContent = [...existingContent, pageLinkBlock];

    const { after } = await import("next/server");
    after(async () => {
      try {
        const { error: appendError } = await supabase
          .from("workspace_pages")
          .update({ content: newContent })
          .eq("id", appendParentId);
        if (appendError) {
          console.warn(
            "[createPage] auto-append parent pageMention failed:",
            appendError.message,
          );
          return;
        }
        const { deleteLiveblocksRoomsForPage } =
          await import("@/lib/workspace/liveblocks-rooms");
        await deleteLiveblocksRoomsForPage(appendParentId, {
          skipIfActive: true,
        });
      } catch (err) {
        console.warn("[createPage] auto-append flow failed:", err);
      }
    });
  }

  // workspace_databases mirror is auto-created by trigger
  // workspace_pages_mirror_insert_trigger (migration 00102) when
  // page_type='database'. No app-side write needed.

  // Bust the data caches the new page must show through (sidebar tree, parent
  // grid, breadcrumb). The live sidebar refreshes from the client tree-changed
  // broadcast its callers fire — server revalidation never propagated into that
  // client component anyway — so we DON'T revalidatePath(..., "layout") here:
  // that only forced the CURRENT route (e.g. the home the user is creating
  // from) to refetch its whole layout RSC right before they navigate away — a
  // wasted heavy round-trip on every create. The tag busts keep every
  // server-rendered surface fresh on its next read.
  const { updateTag } = await import("next/cache");
  updateTag("workspace-tree");
  updateTag("workspace-children");
  updateTag("page-ancestors");

  return data as WorkspacePage;
}

export async function createDatabase(
  parentId: string | null,
  title: string,
  defaultProperties?: {
    name: string;
    type: string;
    options?: Record<string, unknown>;
  }[],
  teamspaceId?: string | null,
  viewType: "table" | "board" | "calendar" = "table",
): Promise<WorkspacePage | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createAdminClient();

  // Create the database page — trigger workspace_pages_mirror_insert_trigger
  // (migration 00102) auto-creates the workspace_databases mirror row.
  const page = await createPage(parentId, title, "database", teamspaceId);
  if (!page) return null;

  // Resolve the auto-created workspace_databases row so we can satisfy
  // the NOT NULL workspace_database_id FK on properties/views.
  const workspaceDatabaseId = await resolveWorkspaceDatabaseId(
    supabase,
    page.id,
  );
  if (!workspaceDatabaseId) {
    console.error(
      "workspace_databases mirror missing after createPage — properties and views skipped:",
      page.id,
    );
    return page;
  }

  // Default Title property + caller-supplied extras + default view all go in
  // parallel. They share the database_id but don't depend on each other; the
  // earlier sequential pattern added an unnecessary round-trip per call,
  // which the user feels as "create feels stuck" in inline /database flows.
  const props = [
    {
      database_id: page.id,
      workspace_database_id: workspaceDatabaseId,
      name: "Title",
      type: "title",
      options: {},
      position: 0,
    },
    ...(defaultProperties || []).map((p, i) => ({
      database_id: page.id,
      workspace_database_id: workspaceDatabaseId,
      name: p.name,
      type: p.type,
      options: p.options || {},
      position: i + 1,
    })),
  ];

  const viewName =
    viewType === "board"
      ? "Board"
      : viewType === "calendar"
        ? "Calendar"
        : "Table";

  const [propsResult, viewResult] = await Promise.all([
    supabase.from("database_properties").insert(props),
    supabase.from("database_views").insert({
      database_id: page.id,
      workspace_database_id: workspaceDatabaseId,
      name: viewName,
      type: viewType,
      config: {},
      position: 0,
    }),
  ]);

  if (propsResult.error) {
    console.error("Error creating default properties:", propsResult.error);
  }
  if (viewResult.error) {
    console.error("Error creating default view:", viewResult.error);
  }

  const { updateTag } = await import("next/cache");
  updateTag("db-schema");
  updateTag("db-views");
  return page;
}

/**
 * Duplicate a page: copy metadata, content, blocks, and (for
 * database_row pages) the row + property values. The new page lands
 * as a sibling of the source — same parent / teamspace, title
 * prefixed "Copy of ".
 *
 * MVP scope:
 *   - Top-level page only. Subpage descendants are NOT cloned —
 *     a follow-up will add recursive copy.
 *   - workspace_blocks rows are duplicated with fresh IDs so the
 *     editor sees them as new blocks (not aliased to the original).
 *   - For database rows: database_rows entry + database_row_values
 *     are cloned; relations point at the same targets (no cascade
 *     duplicate of related rows, matching Notion).
 *
 * Returns the new page or null on failure. Caller needs edit access
 * on the source page (and parent, since we insert under it).
 */
export async function duplicatePage(
  pageId: string,
): Promise<WorkspacePage | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  // pageId is interpolated into an unescaped PostgREST .or() filter later;
  // require a plain UUID so a crafted value can't break out of the filter.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pageId))
    return null;

  const supabase = await createAdminClient();
  const { data: src, error: srcErr } = await supabase
    .from("workspace_pages")
    .select("*")
    .eq("id", pageId)
    .maybeSingle();
  if (srcErr || !src) {
    console.error("[duplicatePage] source page not found", srcErr);
    return null;
  }
  // Edit access on the source covers the duplicate intent: cloning
  // is a write into the same parent + creates a copy that inherits
  // the source's reachability. canEditWorkspacePage applies the same
  // teamspace + page_permissions check as updatePageContent.
  if (!(await canEditWorkspacePage(pageId, user))) return null;

  const newId = crypto.randomUUID();
  // Sibling position: insert right after the source by bumping the
  // source's position by 0.5 (Notion-style fractional ordering).
  // The next time someone moves a page the positions get normalised.
  const nextPos = ((src.position as number | null) ?? 0) + 0.5;

  const insertPayload: Record<string, unknown> = {
    id: newId,
    org_id: src.org_id,
    title: src.title ? `Copy of ${src.title}` : "Copy of Untitled",
    icon: src.icon,
    cover_url: src.cover_url,
    parent_id: src.parent_id,
    teamspace_id: src.teamspace_id,
    page_type: src.page_type,
    content: src.content,
    content_after: src.content_after,
    position: nextPos,
    created_by: user.id,
  };
  const { data: created, error: insertErr } = await supabase
    .from("workspace_pages")
    .insert(insertPayload)
    .select("*")
    .single();
  if (insertErr || !created) {
    console.error("[duplicatePage] insert failed", insertErr);
    return null;
  }

  // Clone workspace_blocks. Each block gets a new id; page_id / row_id
  // get repointed to the new page. parent_block_id needs the same
  // remapping so nested block trees survive. We do that with an id
  // map built from the source blocks.
  const { data: srcBlocks } = await supabase
    .from("workspace_blocks")
    .select("*")
    .or(`page_id.eq.${pageId},row_id.eq.${pageId}`);
  if (srcBlocks && srcBlocks.length > 0) {
    const idMap = new Map<string, string>();
    for (const b of srcBlocks as Array<{ id: string }>) {
      idMap.set(b.id, crypto.randomUUID());
    }
    const cloned = (
      srcBlocks as Array<Record<string, unknown> & { id: string }>
    ).map((b) => {
      const newBlockId = idMap.get(b.id)!;
      const newParent = b.parent_block_id
        ? (idMap.get(b.parent_block_id as string) ?? null)
        : null;
      const newPageId = b.page_id ? newId : null;
      const newRowId = b.row_id ? newId : null;
      return {
        ...b,
        id: newBlockId,
        page_id: newPageId,
        row_id: newRowId,
        parent_block_id: newParent,
        created_by: user.id,
        last_edited_by: user.id,
      };
    });
    const { error: blocksErr } = await supabase
      .from("workspace_blocks")
      .insert(cloned);
    if (blocksErr) {
      console.error(
        "[duplicatePage] workspace_blocks clone failed (page still created)",
        blocksErr,
      );
    }
  }

  // Database-row clone: copy the database_rows mirror + every
  // database_row_values record. Relations carry through verbatim
  // (Notion's copy keeps relation targets pointing at the same rows).
  if (src.page_type === "database_row") {
    const { data: srcRow } = await supabase
      .from("database_rows")
      .select("*")
      .eq("id", pageId)
      .maybeSingle();
    if (srcRow) {
      await supabase
        .from("database_rows")
        .insert({ ...srcRow, id: newId, created_by: user.id });
    }
    const { data: srcValues } = await supabase
      .from("database_row_values")
      .select("property_id, value")
      .eq("row_id", pageId);
    if (srcValues && srcValues.length > 0) {
      await supabase.from("database_row_values").insert(
        (srcValues as Array<{ property_id: string; value: unknown }>).map(
          (v) => ({
            row_id: newId,
            property_id: v.property_id,
            value: v.value,
          }),
        ),
      );
    }
  }

  const { revalidatePath, updateTag } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");
  updateTag("workspace-tree");
  updateTag("workspace-children");
  if (created.parent_id) {
    updateTag(`workspace-children-${created.parent_id}`);
  }
  return created as unknown as WorkspacePage;
}

export async function archivePage(pageId: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();
  // Org resolution ∥ author-mutation gate — independent reads, one round-trip.
  const [pageOrgId, canMutate] = await Promise.all([
    resolvePageOrgId(supabase, pageId),
    canMutatePageByAuthor(supabase, pageId, user),
  ]);
  if (!pageOrgId || !canMutate) return false;

  const { error } = await supabase
    .from("workspace_pages")
    .update({
      is_archived: true,
      archived_at: new Date().toISOString(),
      archived_by: user.id,
    })
    .eq("id", pageId)
    .eq("org_id", pageOrgId);

  if (error) {
    console.error("Error archiving page:", error);
    return false;
  }

  // Mirror handled by trigger workspace_pages_mirror_metadata_trigger.

  const { revalidatePath, updateTag } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");
  updateTag("workspace-tree");
  updateTag("workspace-children");
  updateTag("page-ancestors");
  return true;
}

/**
 * Undo an archive. Restores is_archived to false and clears the audit
 * columns so a later re-archive captures the fresh actor / timestamp.
 */
export async function restorePage(pageId: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();
  const pageOrgId = await resolvePageOrgId(supabase, pageId);
  if (!pageOrgId) return false;

  const { error } = await supabase
    .from("workspace_pages")
    .update({
      is_archived: false,
      archived_at: null,
      archived_by: null,
    })
    .eq("id", pageId)
    .eq("org_id", pageOrgId);

  if (error) {
    console.error("Error restoring page:", error);
    return false;
  }

  // Mirror handled by trigger workspace_pages_mirror_metadata_trigger.

  const { revalidatePath, updateTag } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");
  updateTag("workspace-tree");
  updateTag("workspace-children");
  updateTag("page-ancestors");
  return true;
}

export type TrashedPage = {
  id: string;
  title: string | null;
  icon: string | null;
  page_type: "page" | "database" | "database_row";
  parent_id: string | null;
  archived_at: string | null;
  archived_by: string | null;
  archived_by_name: string | null;
};

/**
 * List every archived page in the current user's org, newest first.
 * Backs the Trash view — joins people so we can show "archived by X".
 */
export async function getTrashedPages(): Promise<TrashedPage[]> {
  const user = await getCurrentUser();
  if (!user) return [];

  const supabase = await createAdminClient();

  const { data, error } = await supabase
    .from("workspace_pages")
    .select(
      `
      id, title, icon, page_type, parent_id, archived_at, archived_by,
      people:archived_by (name)
    `,
    )
    .eq("org_id", user.org_id)
    .eq("is_archived", true)
    .order("archived_at", { ascending: false });

  if (error) {
    console.error("Error listing trashed pages:", error);
    return [];
  }

  return (data || []).map((row) => {
    const person = row.people as unknown as { name: string | null } | null;
    return {
      id: row.id as string,
      title: (row.title as string | null) ?? null,
      icon: (row.icon as string | null) ?? null,
      page_type: row.page_type as TrashedPage["page_type"],
      parent_id: (row.parent_id as string | null) ?? null,
      archived_at: (row.archived_at as string | null) ?? null,
      archived_by: (row.archived_by as string | null) ?? null,
      archived_by_name: person?.name ?? null,
    };
  });
}

export async function deletePage(
  pageId: string,
  // Internal flag for the recursive descendant pass. Top-level callers
  // never pass this. The authorship gate runs only at the entry point
  // so a member deleting their own page still cascades through any
  // owner-authored descendants underneath it (Notion semantics).
  _skipAuthCheck = false,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();
  // Org resolution ∥ author gate (skipped on the recursive descendant pass) —
  // independent reads, one round-trip at the entry point.
  const [pageOrgId, canMutate] = await Promise.all([
    resolvePageOrgId(supabase, pageId),
    _skipAuthCheck
      ? Promise.resolve(true)
      : canMutatePageByAuthor(supabase, pageId, user),
  ]);
  if (!pageOrgId) return false;
  if (!_skipAuthCheck && !canMutate) return false;

  // Strip this id from every relation array that references it BEFORE
  // the cascade, so rollups recompute correctly and no cell renders a
  // dangling chip. The SQL function (migration 00106) is a no-op for
  // non-row pages, so calling it unconditionally here costs one
  // round-trip per call but keeps the contract symmetric with deleteRow.
  const { error: cleanupError } = await supabase.rpc(
    "cleanup_relation_refs_to_row",
    { p_dead_row_id: pageId },
  );
  if (cleanupError) {
    console.error(
      "Error cleaning relation refs before deletePage:",
      cleanupError,
    );
    // Non-fatal — see deleteRow for rationale.
  }

  // Get all descendant pages (rows, subpages)
  const { data: descendants } = await supabase
    .from("workspace_pages")
    .select("id")
    .eq("parent_id", pageId);

  const descendantIds = (descendants || []).map((d) => d.id);

  // Recursively delete descendant pages. database_row_values entries
  // for descendants are FK-cascaded on workspace_pages delete, so no
  // explicit cleanup is needed here. Each recursive deletePage call
  // re-runs cleanup_relation_refs_to_row for that descendant, so a
  // database purge cleans every row's references on the way down.
  if (descendantIds.length > 0) {
    for (const childId of descendantIds) {
      await deletePage(childId, true);
    }
  }

  // Delete database properties, views if it's a database. The FK cascade
  // on database_row_values.row_id (ON DELETE CASCADE) cleans the legacy
  // values when the page itself is deleted below. The two deletes target
  // unrelated tables — run them in parallel (one round-trip, not two).
  await Promise.all([
    supabase.from("database_properties").delete().eq("database_id", pageId),
    supabase.from("database_views").delete().eq("database_id", pageId),
  ]);

  // Delete the page itself
  const { error } = await supabase
    .from("workspace_pages")
    .delete()
    .eq("id", pageId)
    .eq("org_id", pageOrgId);

  if (error) {
    console.error("Error deleting page:", error);
    return false;
  }

  const { revalidatePath } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");
  return true;
}

/**
 * Empty the trash — permanently delete every archived page in the org.
 * Returns the number of pages purged.
 */
export async function emptyTrash(): Promise<number> {
  const user = await getCurrentUser();
  if (!user) return 0;

  const supabase = await createAdminClient();

  const { data: archived } = await supabase
    .from("workspace_pages")
    .select("id")
    .eq("org_id", user.org_id)
    .eq("is_archived", true);

  const ids = (archived || []).map((r) => r.id as string);
  let purged = 0;
  for (const id of ids) {
    const ok = await deletePage(id);
    if (ok) purged += 1;
  }
  return purged;
}

export async function updatePageIcon(
  pageId: string,
  icon: string | null,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  // Edit gate ∥ org resolution — independent reads, one round-trip.
  const [canEdit, pageOrgId] = await Promise.all([
    canEditWorkspacePage(pageId, user),
    resolvePageOrgId(supabase, pageId),
  ]);
  if (!canEdit || !pageOrgId) return false;

  const { error } = await supabase
    .from("workspace_pages")
    .update({ icon })
    .eq("id", pageId)
    .eq("org_id", pageOrgId);

  if (error) {
    console.error("Error updating page icon:", error);
    return false;
  }

  // Mirror handled by trigger workspace_pages_mirror_metadata_trigger.

  // Bust ONLY the caches that show this page's icon elsewhere — the icon
  // otherwise reverts on navigate once the SC cache re-serves the old value.
  // Same reasoning as updatePageTitle: a layout-wide revalidatePath would make
  // Next refetch the whole workspace layout RSC on every icon change. The
  // current page's header + breadcrumb icon are already optimistic
  // (setPageIcon / pageIcon), and the sidebar updates from the tree-changed
  // broadcast, so the targeted tag busts are enough.
  const { updateTag } = await import("next/cache");
  updateTag("workspace-tree");
  updateTag("workspace-children");
  updateTag("page-ancestors");

  return true;
}

export async function updatePageCover(
  pageId: string,
  coverUrl: string | null,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  const pageOrgId = await resolvePageOrgId(supabase, pageId);
  if (!pageOrgId) return false;

  const { error } = await supabase
    .from("workspace_pages")
    .update({ cover_url: coverUrl })
    .eq("id", pageId)
    .eq("org_id", pageOrgId);

  if (error) {
    console.error("Error updating page cover:", error);
    return false;
  }

  // Mirror handled by trigger workspace_pages_mirror_metadata_trigger.

  return true;
}

export async function movePage(
  pageId: string,
  newParentId: string | null,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();
  const pageOrgId = await resolvePageOrgId(supabase, pageId);
  if (!pageOrgId) return false;

  // Reject self-drop and cycle-creating drops. If pageId appears anywhere in
  // newParentId's ancestry, making it the parent would make pageId an ancestor
  // of itself. The old guard walked parent_id up one query per hop (up to 64
  // sequential cross-region round-trips); get_page_ancestors resolves the whole
  // chain root-first in a single recursive-SQL call. The chain includes
  // newParentId itself, so this also covers the direct self-drop.
  if (newParentId === pageId) return false;
  if (newParentId) {
    const { data: ancestors } = await supabase.rpc("get_page_ancestors", {
      p_page_id: newParentId,
      p_org_id: pageOrgId,
    });
    const ancestorIds = ((ancestors as { id: string }[]) || []).map(
      (a) => a.id,
    );
    if (ancestorIds.includes(pageId)) return false;
  }

  // Get max position in target
  const query = supabase
    .from("workspace_pages")
    .select("position")
    .eq("org_id", pageOrgId)
    .order("position", { ascending: false })
    .limit(1);

  if (newParentId) {
    query.eq("parent_id", newParentId);
  } else {
    query.is("parent_id", null);
  }

  const { data: lastPage } = await query.maybeSingle();
  const position = (lastPage?.position ?? 0) + 1;

  const { error } = await supabase
    .from("workspace_pages")
    .update({ parent_id: newParentId, position })
    .eq("id", pageId)
    .eq("org_id", pageOrgId);

  if (error) {
    console.error("Error moving page:", error);
    return false;
  }

  // Auto-append a pageLink / databaseEmbed BLOCK to the new parent's
  // content so the moved page appears inline in the parent's editor —
  // not just in the sidebar tree. Without this, dragging "Test" into
  // "About Us" via the grid put Test under About Us in the DB but the
  // About Us editor stayed empty, identical to before the drag.
  //
  // Mirrors createPage's auto-append (3960+) so move-to-parent behaves
  // identically to create-under-parent: drag handle treats the moved
  // page as a block, /-commands work, and the user sees the reference
  // exactly where they'd expect it.
  //
  // Skip when:
  //   - newParentId is null (top-level move — no editor to write to)
  //   - parent already references this child (via pageMention, pageLink,
  //     or databaseEmbed) — keep the operation idempotent and don't
  //     duplicate references on repeated drags
  if (newParentId) {
    const { data: parentRow } = await supabase
      .from("workspace_pages")
      .select("id, content, page_type")
      .eq("id", newParentId)
      .maybeSingle();
    const parent = parentRow as {
      id: string;
      content: unknown;
      page_type: string | null;
    } | null;
    // Editor lives on regular pages only — database wrappers store
    // their rows separately and shouldn't have child references stuffed
    // into their intro-notes column.
    if (parent?.page_type === "page") {
      const { data: movedChild } = await supabase
        .from("workspace_pages")
        .select("page_type")
        .eq("id", pageId)
        .maybeSingle();
      const childType =
        (movedChild as { page_type?: string } | null)?.page_type ?? "page";
      const existingContent = Array.isArray(parent.content)
        ? (parent.content as unknown[])
        : [];
      // Walk the content (top level + inside columnList children) to
      // detect existing references. jsonb_path_query_array is the SQL
      // equivalent but here we're in JS so do a recursive scan.
      const hasReference = (() => {
        const stack: unknown[] = [...existingContent];
        while (stack.length) {
          const node = stack.pop();
          if (!node || typeof node !== "object") continue;
          const b = node as {
            type?: unknown;
            props?: { pageId?: unknown; databaseId?: unknown };
            content?: unknown;
            children?: unknown;
          };
          if (
            b.type === "pageLink" &&
            (b.props as { pageId?: unknown })?.pageId === pageId
          ) {
            return true;
          }
          if (
            b.type === "databaseEmbed" &&
            (b.props as { databaseId?: unknown })?.databaseId === pageId
          ) {
            return true;
          }
          if (Array.isArray(b.content)) {
            for (const inline of b.content) {
              if (!inline || typeof inline !== "object") continue;
              const i = inline as {
                type?: unknown;
                props?: { pageId?: unknown };
              };
              if (
                i.type === "pageMention" &&
                (i.props as { pageId?: unknown })?.pageId === pageId
              ) {
                return true;
              }
            }
          }
          if (Array.isArray(b.children)) {
            for (const c of b.children) stack.push(c);
          }
        }
        return false;
      })();

      if (!hasReference) {
        const newBlock =
          childType === "database"
            ? {
                id: crypto.randomUUID(),
                type: "databaseEmbed",
                props: { databaseId: pageId },
                children: [],
              }
            : {
                id: crypto.randomUUID(),
                type: "pageLink",
                props: { pageId },
                children: [],
              };
        const newContent = [...existingContent, newBlock];

        const { after } = await import("next/server");
        after(async () => {
          try {
            const { error: appendError } = await supabase
              .from("workspace_pages")
              .update({ content: newContent })
              .eq("id", newParentId);
            if (appendError) {
              console.warn(
                "[movePage] auto-append parent reference failed:",
                appendError.message,
              );
              return;
            }
            // Flush the parent's Liveblocks room so the next viewer
            // re-seeds from the freshly-augmented DB content. Skip if
            // someone is actively editing — their Yjs state is the
            // authoritative editing surface and we don't want to
            // discard their in-progress changes mid-keystroke. They'll
            // see the new reference on their next reload.
            const { deleteLiveblocksRoomsForPage } =
              await import("@/lib/workspace/liveblocks-rooms");
            await deleteLiveblocksRoomsForPage(newParentId, {
              skipIfActive: true,
            });
          } catch (err) {
            console.warn("[movePage] auto-append flow failed:", err);
          }
        });
      }
    }
  }

  // Bust the unstable_cache layers that feed both the sidebar tree and
  // the dashboard grid — without these the moved page keeps showing in
  // its old location for up to 60s after the DB UPDATE commits.
  // Pattern mirrors updatePageTitle / movePageToTeamspace above.
  const { revalidatePath, updateTag } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");
  updateTag("workspace-tree");
  updateTag("workspace-children");
  updateTag("page-ancestors");

  return true;
}

// ============================================================
// Database Property Management
// ============================================================

/**
 * Phase 3 dual-write helper: resolve workspace_databases.id for a given
 * legacy databaseId (which is the workspace_pages.id of a page_type='database'
 * row). Returns null if no mirror row exists yet — caller should treat as
 * a hard error rather than silently proceed, because database_properties
 * and database_views have NOT NULL FKs on workspace_database_id.
 */
// Request-scoped memo: a database page load resolves the same page→
// workspace_database id three times (getDatabaseProperties, getDatabaseViews,
// getDatabaseRowsImpl all run it in parallel on the SAME pageId). React cache()
// collapses those identical lookups to a single DB query per request, keyed by
// pageId. Every caller already uses an admin client, so resolving with a fresh
// admin client inside the memo is behaviour-preserving.
const resolveWorkspaceDatabaseIdCached = cache(
  async (pageId: string): Promise<string | null> => {
    const admin = await createAdminClient();
    const { data } = await admin
      .from("workspace_databases")
      .select("id")
      .eq("page_id", pageId)
      .maybeSingle();
    return (data?.id as string) ?? null;
  },
);

async function resolveWorkspaceDatabaseId(
  // Kept for call-site compatibility; the cached resolver uses its own admin
  // client (all callers pass admin clients, so this is behaviour-preserving).
  _supabase: unknown,
  pageId: string,
): Promise<string | null> {
  return resolveWorkspaceDatabaseIdCached(pageId);
}

export async function createDatabaseProperty(
  databaseId: string,
  property: { name: string; type: string; options?: Record<string, unknown> },
): Promise<DatabaseProperty | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createAdminClient();

  // Phase 3 dual-write: populate the new workspace_database_id parallel
  // column alongside the legacy database_id. The new column is NOT NULL
  // (enforced in 00076) so writes that only set database_id would fail.
  // Lookup the workspaces_databases row that mirrors this page.
  const workspaceDatabaseId = await resolveWorkspaceDatabaseId(
    supabase,
    databaseId,
  );
  if (!workspaceDatabaseId) {
    console.error(
      "Cannot create database property — no workspace_databases row for page:",
      databaseId,
    );
    return null;
  }

  // Get max position
  const { data: lastProp } = await supabase
    .from("database_properties")
    .select("position")
    .eq("database_id", databaseId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const position = (lastProp?.position ?? 0) + 1;

  const { data, error } = await supabase
    .from("database_properties")
    .insert({
      database_id: databaseId,
      workspace_database_id: workspaceDatabaseId,
      name: property.name,
      type: property.type,
      options: property.options || {},
      position,
    })
    .select()
    .single();

  if (error) {
    console.error("Error creating database property:", error);
    return null;
  }

  const { updateTag } = await import("next/cache");
  updateTag("db-schema");
  return data as DatabaseProperty;
}

export async function updateDatabaseProperty(
  propertyId: string,
  updates: { name?: string; type?: string; options?: Record<string, unknown> },
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  const { error } = await supabase
    .from("database_properties")
    .update(updates)
    .eq("id", propertyId);

  if (error) {
    console.error("Error updating database property:", error);
    return false;
  }

  const { updateTag } = await import("next/cache");
  updateTag("db-schema");
  return true;
}

export async function deleteDatabaseProperty(
  propertyId: string,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  // database_row_values entries for this property are FK-cascaded on
  // database_properties delete (ON DELETE CASCADE on property_id).
  // database_rows.properties JSONB keys are not FK-cascaded — when the
  // property goes away, stale keys stay in JSONB. They're harmless
  // (no UI surface looks them up without joining database_properties)
  // and a periodic cleanup can purge them later.
  const { error } = await supabase
    .from("database_properties")
    .delete()
    .eq("id", propertyId);

  if (error) {
    console.error("Error deleting database property:", error);
    return false;
  }

  const { updateTag } = await import("next/cache");
  updateTag("db-schema");
  return true;
}

// ============================================================
// Row Management
// ============================================================

export async function deleteRow(rowId: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();
  const rowOrgId = await resolvePageOrgId(supabase, rowId);
  if (!rowOrgId) return false;

  if (!(await canMutatePageByAuthor(supabase, rowId, user))) return false;

  // Legacy row values are FK-cascaded by the workspace_pages delete below
  // (ON DELETE CASCADE on database_row_values.row_id).

  // Strip this row's id from every relation array that references it
  // BEFORE the actual delete, so rollups recompute correctly on the
  // next read and the cell never renders a dangling chip. Migration
  // 00106 owns the SQL — idempotent and atomic per property.
  const { error: cleanupError } = await supabase.rpc(
    "cleanup_relation_refs_to_row",
    { p_dead_row_id: rowId },
  );
  if (cleanupError) {
    console.error(
      "Error cleaning relation refs before deleteRow:",
      cleanupError,
    );
    // Non-fatal: continue with the delete so the user's action lands.
    // Worst case is the same drift as before this fix; better than
    // refusing to delete.
  }

  // Delete subpages
  const { data: subpages } = await supabase
    .from("workspace_pages")
    .select("id")
    .eq("parent_id", rowId);

  if (subpages && subpages.length > 0) {
    for (const sp of subpages) {
      await deletePage(sp.id, true);
    }
  }

  // Delete the row
  const { error } = await supabase
    .from("workspace_pages")
    .delete()
    .eq("id", rowId)
    .eq("org_id", rowOrgId);

  if (error) {
    console.error("Error deleting row:", error);
    return false;
  }

  const { updateTag } = await import("next/cache");
  updateTag("db-rows");
  return true;
}

// ============================================================
// Subpage Templates (auto-create subpages when row moves to a column)
// ============================================================

export async function applySubpageTemplates(
  rowId: string,
  databaseId: string,
  propertyId: string,
  columnLabel: string,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  // Get property options to check for subpage_templates
  const { data: prop } = await supabase
    .from("database_properties")
    .select("options")
    .eq("id", propertyId)
    .single();

  if (!prop?.options) return false;

  const options = prop.options as Record<string, unknown>;
  const templates = options.subpage_templates as
    | Record<string, string[]>
    | undefined;
  if (!templates) return false;

  // Collect all template names across all stages
  const allTemplateNames = new Set<string>();
  for (const names of Object.values(templates)) {
    for (const n of names) allTemplateNames.add(n);
  }

  // Determine which templates should be active for the current stage.
  // Templates activate at their defined stage and stay active for all later stages.
  // The property stores its ordered choice list under `options.options` as
  // an array of `{ id, label, color }` objects — NOT under `options.values`.
  // The previous read of `options.values` always came back undefined, so
  // stageOrder was [], the walk-back loop never ran, and templates only
  // ever fired on the exact stage they were defined for. Adil's repro:
  // "The video" sat in Pre-Editing Phase with zero subpages even though
  // Scripting (an earlier stage) had Script/Resources/Research configured.
  // Pull labels in order out of the options array so the persistence
  // semantics actually work.
  const optionRows = (options.options as Array<{ label?: unknown }>) ?? [];
  const stageOrder = optionRows
    .map((o) => (typeof o?.label === "string" ? o.label : null))
    .filter((l): l is string => l !== null);
  const currentIndex = stageOrder.indexOf(columnLabel);

  let currentTemplates: string[] = [];
  if (templates[columnLabel]) {
    currentTemplates = templates[columnLabel];
  } else if (currentIndex >= 0) {
    // Check if any earlier stage has templates — if so, keep them active
    for (let i = currentIndex - 1; i >= 0; i--) {
      if (templates[stageOrder[i]]) {
        currentTemplates = templates[stageOrder[i]];
        break;
      }
    }
  }

  // Get all subpages (including archived) that are template pages
  const { data: allSubpages } = await supabase
    .from("workspace_pages")
    .select("id, title, is_archived")
    .eq("parent_id", rowId)
    .eq("page_type", "page");

  const templateSubpages = (allSubpages || []).filter((p) =>
    allTemplateNames.has(p.title),
  );

  if (currentTemplates.length === 0) {
    // No templates for this stage — archive all template subpages
    for (const sp of templateSubpages) {
      if (!sp.is_archived) {
        await supabase
          .from("workspace_pages")
          .update({ is_archived: true })
          .eq("id", sp.id);
      }
    }
    // Invalidate caches the sidebar / row-detail tree reads from so the
    // archived subpages disappear on next render without a hard refresh.
    // workspace-children covers both getWorkspaceChildren and the
    // cachedRowSubpages helper (they share the tag).
    const { updateTag } = await import("next/cache");
    updateTag("workspace-children");
    return true;
  }

  // Stage has templates — unarchive matching, create missing, archive others
  const neededSet = new Set(currentTemplates);

  for (const sp of templateSubpages) {
    if (neededSet.has(sp.title)) {
      // Unarchive if archived
      if (sp.is_archived) {
        await supabase
          .from("workspace_pages")
          .update({ is_archived: false })
          .eq("id", sp.id);
      }
      neededSet.delete(sp.title);
    } else {
      // Not needed for this stage — archive
      if (!sp.is_archived) {
        await supabase
          .from("workspace_pages")
          .update({ is_archived: true })
          .eq("id", sp.id);
      }
    }
  }

  // Create any still missing. The subpage_templates property option stores
  // only TITLES per stage — to fill the page body we look up
  // workspace_templates.child_pages for this database and match by title.
  // Without this lookup the inserted subpages were empty (the visible
  // "Get started with: Templates" placeholder users have been seeing).
  const activeCount = templateSubpages.filter((p) => !p.is_archived).length;
  let pos = activeCount + 1;

  // Resolve the row's actual org_id rather than trusting user.org_id
  // (the cookie can mismatch on cross-org workspace nav). Same fix
  // pattern as createDatabaseRow / applyTemplateToPage.
  const { data: rowMeta } = await supabase
    .from("workspace_pages")
    .select("org_id")
    .eq("id", rowId)
    .maybeSingle();
  const targetOrgId = (rowMeta?.org_id as string) ?? user.org_id;

  if (neededSet.size > 0) {
    // Pull every template's child_pages for this database, then build a
    // title -> content map. Tiebreaker when multiple templates declare
    // the same title: the database's default template wins. There is no
    // stage->template binding in the schema (subpage_templates carries
    // only titles), so the default is the closest signal of "the
    // canonical template for this database."
    const { data: templates } = await supabase
      .from("workspace_templates")
      .select("child_pages, is_default, updated_at")
      .eq("database_id", databaseId)
      .eq("org_id", targetOrgId)
      // ORDER iterates non-defaults first; the default template's
      // children write last and therefore overwrite duplicates.
      .order("is_default", { ascending: true })
      .order("updated_at", { ascending: true });

    const titleToContent = new Map<string, unknown[]>();
    for (const t of templates ?? []) {
      const children =
        (t.child_pages as Array<{
          title?: string;
          content?: unknown[];
        }> | null) ?? [];
      for (const child of children) {
        if (typeof child?.title === "string") {
          titleToContent.set(child.title, child.content ?? []);
        }
      }
    }

    for (const name of neededSet) {
      await supabase.from("workspace_pages").insert({
        org_id: targetOrgId,
        title: name,
        parent_id: rowId,
        page_type: "page",
        position: pos++,
        created_by: user.id,
        content: titleToContent.get(name) ?? [],
      });
    }
  }

  // Invalidate the sidebar / row-detail tree cache so the new (and
  // archived) subpages surface on the next render. Without this the
  // user has to hard-refresh to see the Script / Resources / Research
  // pages spawn after dropping a row into the Scripting column —
  // exactly the bug the AI Labs team was hitting on the Pipeline DB.
  // router.refresh() only re-runs the route's server boundary; the
  // unstable_cache layer behind getWorkspaceChildren / cachedRowSubpages
  // would still serve the pre-mutation tree until the 60 s TTL expired.
  const { updateTag } = await import("next/cache");
  updateTag("workspace-children");

  return true;
}

/**
 * Idempotent self-heal: ensures the row's subpage templates match
 * its CURRENT status values across every status/select property
 * that has `subpage_templates` configured.
 *
 * Why this exists separately from applySubpageTemplates:
 * applySubpageTemplates fires only on UI-driven status changes. Rows
 * that were imported, created already at a later stage, or moved
 * via API never received their templates. Calling this on row
 * detail page load self-heals drift on next visit without spamming
 * writes (no-op when state is already consistent).
 *
 * Returns true if anything was applied; false on no-op / failure.
 */
export async function ensureSubpageTemplatesForRow(
  rowId: string,
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  // Resolve the parent database id. Row may live in either the
  // legacy workspace_pages (page_type='database_row') OR the new
  // database_rows table — handle both so future migrations don't
  // break this path.
  let databaseId: string | null = null;
  const { data: legacyRow } = await supabase
    .from("workspace_pages")
    .select("parent_id, page_type")
    .eq("id", rowId)
    .maybeSingle();
  if (
    legacyRow &&
    (legacyRow as { page_type: string }).page_type === "database_row"
  ) {
    databaseId = (legacyRow as { parent_id: string | null }).parent_id;
  }
  if (!databaseId) {
    const { data: newRow } = await supabase
      .from("database_rows")
      .select("database_id")
      .eq("id", rowId)
      .maybeSingle();
    databaseId =
      (newRow as { database_id: string } | null)?.database_id ?? null;
  }
  if (!databaseId) return false;

  // Find every status/select property on the database that has
  // subpage_templates configured.
  const { data: props } = await supabase
    .from("database_properties")
    .select("id, type, options")
    .eq("database_id", databaseId)
    .in("type", ["select", "status"]);
  if (!props) return false;

  const propsWithTemplates = (
    props as Array<{
      id: string;
      type: string;
      options: Record<string, unknown> | null;
    }>
  ).filter(
    (p) =>
      p.options &&
      typeof p.options === "object" &&
      p.options !== null &&
      "subpage_templates" in p.options &&
      p.options.subpage_templates &&
      typeof p.options.subpage_templates === "object",
  );
  if (propsWithTemplates.length === 0) return false;

  // For each such property, read the row's current value and call
  // applySubpageTemplates. Legacy rows store values in
  // database_row_values; new rows carry them in database_rows.properties.
  let appliedAny = false;
  for (const prop of propsWithTemplates) {
    let value: string | null = null;

    const { data: valueRow } = await supabase
      .from("database_row_values")
      .select("value")
      .eq("row_id", rowId)
      .eq("property_id", prop.id)
      .maybeSingle();
    const raw = (valueRow as { value: unknown } | null)?.value;
    if (typeof raw === "string") value = raw;
    else if (raw && typeof raw === "object" && "value" in raw) {
      const v = (raw as { value: unknown }).value;
      if (typeof v === "string") value = v;
    }

    if (!value) {
      // Try new-format row.properties as fallback.
      const { data: newRow } = await supabase
        .from("database_rows")
        .select("properties")
        .eq("id", rowId)
        .maybeSingle();
      const props2 = (newRow as { properties: Record<string, unknown> } | null)
        ?.properties;
      const v = props2?.[prop.id];
      if (typeof v === "string") value = v;
    }

    if (!value) continue;

    const ok = await applySubpageTemplates(rowId, databaseId, prop.id, value);
    if (ok) appliedAny = true;
  }

  return appliedAny;
}

// ============================================================
// View Management
// ============================================================

export async function createDatabaseView(
  databaseId: string,
  view: {
    name: string;
    type: "table" | "board" | "calendar" | "gallery" | "list" | "timeline";
    config?: Record<string, unknown>;
  },
): Promise<DatabaseView | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createAdminClient();

  // Phase 3 dual-write — see createDatabaseProperty for rationale.
  const workspaceDatabaseId = await resolveWorkspaceDatabaseId(
    supabase,
    databaseId,
  );
  if (!workspaceDatabaseId) {
    console.error(
      "Cannot create database view — no workspace_databases row for page:",
      databaseId,
    );
    return null;
  }

  // Get max position
  const { data: lastView } = await supabase
    .from("database_views")
    .select("position")
    .eq("database_id", databaseId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const position = (lastView?.position ?? 0) + 1;

  const { data, error } = await supabase
    .from("database_views")
    .insert({
      database_id: databaseId,
      workspace_database_id: workspaceDatabaseId,
      name: view.name,
      type: view.type,
      config: view.config || {},
      position,
    })
    .select()
    .single();

  if (error) {
    console.error("Error creating database view:", error);
    return null;
  }

  const { updateTag } = await import("next/cache");
  updateTag("db-views");
  return data as DatabaseView;
}

export async function updateDatabaseView(
  viewId: string,
  updates: {
    name?: string;
    type?: "table" | "board" | "calendar" | "gallery";
    config?: Record<string, unknown>;
  },
): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  const { error } = await supabase
    .from("database_views")
    .update(updates)
    .eq("id", viewId);

  if (error) {
    console.error("Error updating database view:", error);
    return false;
  }

  const { updateTag } = await import("next/cache");
  updateTag("db-views");
  return true;
}

export async function deleteDatabaseView(viewId: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();

  const { error } = await supabase
    .from("database_views")
    .delete()
    .eq("id", viewId);

  if (error) {
    console.error("Error deleting database view:", error);
    return false;
  }

  const { updateTag } = await import("next/cache");
  updateTag("db-views");
  return true;
}

// ============================================================
// File Uploads
// ============================================================

export async function uploadWorkspaceFile(
  formData: FormData,
): Promise<{ url: string; size: number; mimeType: string } | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const file = formData.get("file") as File;
  if (!file) return null;

  const supabase = await createAdminClient();

  // Generate unique path: orgId/pageId/timestamp-filename
  const pageId = formData.get("pageId") as string;
  const ext = file.name.split(".").pop() || "bin";
  const timestamp = Date.now();
  const path = `${user.org_id}/${pageId || "general"}/${timestamp}.${ext}`;

  const { error } = await supabase.storage
    .from("workspace-files")
    .upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type || undefined,
    });

  if (error) {
    console.error("Error uploading file:", error);
    return null;
  }

  // Inline-renderable types skip the ?download query so a click on the
  // file block opens them in a new tab instead of triggering a Save-As.
  // Browsers will:
  //   - Images / PDF / video / audio → render natively in the new tab.
  //   - Markdown / plain text / csv → show as plain text (no .md
  //     renderer in the browser, but at least it's visible without
  //     downloading first).
  // Anything else (Office docs, zip, archives) keeps the download
  // hint because the browser can't render them anyway.
  const isInline =
    file.type.startsWith("image/") ||
    file.type === "application/pdf" ||
    file.type === "text/markdown" ||
    file.type === "text/x-markdown" ||
    file.type === "text/plain" ||
    file.type === "text/csv" ||
    file.type.startsWith("video/") ||
    file.type.startsWith("audio/");
  const { data: urlData } = supabase.storage
    .from("workspace-files")
    .getPublicUrl(path, isInline ? undefined : { download: file.name });

  // Size is carried in a URL fragment so the block persists it without
  // needing a dedicated prop. Fragments are client-only — servers and
  // Supabase see the same URL, browsers parse the suffix.
  const urlWithSize = `${urlData.publicUrl}#size=${file.size}&mime=${encodeURIComponent(file.type || "application/octet-stream")}`;

  return {
    url: urlWithSize,
    size: file.size,
    mimeType: file.type || "application/octet-stream",
  };
}

/**
 * List the org's already-uploaded images for the "Reference an image" picker.
 *
 * There's no files table — uploaded images live as image blocks, so we read
 * them straight from `workspace_blocks` (org_id + type='image' is indexed),
 * newest first, and dedupe by URL (the same file can back many blocks). Org-
 * scoped: the picker shows every image in the workspace, matching the chosen
 * "whole workspace" scope. Returns the public URL + original filename so the
 * picker can render thumbnails and search by name.
 */
export async function listWorkspaceImages(): Promise<WorkspaceImage[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("workspace_blocks")
    .select("properties, created_at")
    .eq("org_id", user.org_id)
    .eq("type", "image")
    .eq("is_archived", false)
    .order("created_at", { ascending: false })
    .limit(400);
  if (error || !data) return [];
  return dedupeImageBlocks(
    data as { properties: unknown; created_at: string }[],
    100,
  );
}

export async function getFavoritePages(
  orgId?: string,
): Promise<WorkspacePage[]> {
  const user = orgId
    ? await getCurrentUserForOrg(orgId)
    : await getCurrentUser();
  if (!user) return [];

  const supabase = await createAdminClient();

  const { data: favs, error: favErr } = await supabase
    .from("workspace_page_favorites")
    .select("page_id, position")
    .eq("person_id", user.id)
    .order("position");

  if (favErr || !favs || favs.length === 0) return [];

  const pageIds = favs.map((f) => f.page_id as string);
  const { data: pages, error: pagesErr } = await supabase
    .from("workspace_pages")
    .select(
      "id, org_id, title, icon, parent_id, teamspace_id, page_type, position, is_archived, created_at, updated_at, cover_url, created_by",
    )
    .in("id", pageIds)
    .eq("org_id", user.org_id)
    .eq("is_archived", false);

  if (pagesErr || !pages) return [];

  // Preserve the favourite ordering — the pages query doesn't honour
  // the favourites.position column, so we re-sort in JS.
  const order = new Map(favs.map((f, i) => [f.page_id as string, i] as const));
  const sorted = [...pages].sort(
    (a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
  );
  return sorted as WorkspacePage[];
}

export async function isPageFavorited(pageId: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;

  const supabase = await createAdminClient();
  const { data } = await supabase
    .from("workspace_page_favorites")
    .select("id")
    .eq("person_id", user.id)
    .eq("page_id", pageId)
    .maybeSingle();

  return !!data;
}

export async function toggleFavoritePage(
  pageId: string,
): Promise<{ favorited: boolean } | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createAdminClient();

  const { data: existing } = await supabase
    .from("workspace_page_favorites")
    .select("id")
    .eq("person_id", user.id)
    .eq("page_id", pageId)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("workspace_page_favorites")
      .delete()
      .eq("id", existing.id);
    if (error) {
      console.error("Error removing favorite:", error);
      return null;
    }
  } else {
    // Append to the end. Querying the max position first keeps new
    // favourites at the bottom of the user's list on add.
    const { data: last } = await supabase
      .from("workspace_page_favorites")
      .select("position")
      .eq("person_id", user.id)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { error } = await supabase.from("workspace_page_favorites").insert({
      org_id: user.org_id,
      person_id: user.id,
      page_id: pageId,
      position: (last?.position ?? 0) + 1,
    });
    if (error) {
      console.error("Error adding favorite:", error);
      return null;
    }
  }

  const { revalidatePath } = await import("next/cache");
  revalidatePath("/org/[orgSlug]/workspace", "layout");

  return { favorited: !existing };
}

// ============================================================
// Liveblocks room reset (admin escape hatch)
// ============================================================

/**
 * Delete the Liveblocks Yjs rooms backing a workspace page so the next
 * editor open re-seeds from server-side initialContent. This is the
 * escape hatch we wished we had during the 2026-05-07 incident:
 * affected pages whose rooms were already populated with empty
 * paragraphs from the broken dual-write would have been one click
 * away from recovery, instead of needing a server-side legacy-fallback
 * + collab re-seed combo.
 *
 * Two rooms per page in this app: `workspace-<pageId>` for the main
 * editor and `workspace-<pageId>-after` for the trailing block on
 * pages that host an inline database. Delete both to be safe — the
 * second call no-ops if the room never existed.
 *
 * Org_owner only. Returns { ok, deleted: string[], error? }.
 */
export async function resetWorkspaceRoom(
  pageId: string,
): Promise<{ ok: boolean; deleted: string[]; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, deleted: [], error: "Not authenticated" };
  if (user.role !== "org_owner") {
    return {
      ok: false,
      deleted: [],
      error: "Only the org owner can reset a Liveblocks room",
    };
  }

  // Verify the page belongs to the caller's org so an org_owner of one
  // org can't reset another org's rooms (the role check alone wouldn't
  // catch cross-org access).
  const supabase = await createAdminClient();
  const { data: page } = await supabase
    .from("workspace_pages")
    .select("id, org_id")
    .eq("id", pageId)
    .single();
  if (!page || page.org_id !== user.org_id) {
    return { ok: false, deleted: [], error: "Page not found in your org" };
  }

  const secret = process.env.LIVEBLOCKS_SECRET_KEY;
  if (!secret) {
    return {
      ok: false,
      deleted: [],
      error: "LIVEBLOCKS_SECRET_KEY env var missing",
    };
  }

  const { Liveblocks } = await import("@liveblocks/node");
  const liveblocks = new Liveblocks({ secret });

  const roomIds = [`workspace-${pageId}`, `workspace-${pageId}-after`];
  const deleted: string[] = [];
  for (const roomId of roomIds) {
    try {
      await liveblocks.deleteRoom(roomId);
      deleted.push(roomId);
    } catch (err) {
      // 404 from Liveblocks just means the room never existed —
      // expected for the `-after` lane on most pages. Log and keep
      // going; only surface the error if BOTH rooms failed.
      const message = err instanceof Error ? err.message : "unknown";
      if (!/not.found|404/i.test(message)) {
        console.error(
          `[resetWorkspaceRoom] failed deleting ${roomId}:`,
          message,
        );
      }
    }
  }

  if (deleted.length === 0) {
    return {
      ok: false,
      deleted,
      error:
        "No rooms were deleted (rooms may not exist or Liveblocks errored)",
    };
  }

  return { ok: true, deleted };
}

// ============================================================
// Search
// ============================================================

export type WorkspaceSearchResult = {
  result_type: "page" | "row" | "content";
  page_id: string;
  page_title: string;
  page_icon: string | null;
  page_type: string;
  snippet: string;
  // Facet fields — populated by search_workspace migration 00127.
  // Optional so consumers / fixtures predating that migration still
  // type-check; the palette guards on null.
  teamspace_id?: string | null;
  updated_at?: string | null;
  last_edited_by?: string | null;
};

export async function searchWorkspace(
  orgId: string,
  query: string,
): Promise<WorkspaceSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 2) return [];

  // Escape ILIKE special chars so user input is treated as a literal string
  const escaped = trimmed.replace(/[%_\\]/g, "\\$&");

  const supabase = await createAdminClient();

  const { data, error } = await supabase.rpc("search_workspace", {
    p_org_id: orgId,
    p_query: escaped,
    p_limit: 20,
  });

  if (error) {
    console.error("searchWorkspace RPC error:", error.message);
    return [];
  }

  return (data ?? []) as WorkspaceSearchResult[];
}
