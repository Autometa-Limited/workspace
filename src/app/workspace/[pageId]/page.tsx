import { notFound } from "next/navigation";
import {
  getWorkspacePage,
  getPageAncestors,
  getFavoritePages,
  getTeamspaces,
  getWorkspaceTree,
  getDatabaseProperties,
  getDatabaseRows,
  getDatabaseViews,
  getDatabaseTemplates,
  getWorkspaceChildren,
  getRowSubpages,
  getPageCommentCount,
  getPageBacklinks,
  getOrgPeople,
} from "@/lib/data/workspace";
import {
  isPageFavorited,
  getRowValues,
  getThreadsState,
  getDatabaseRowsFirstPage,
  workspacePageExists,
} from "@/lib/actions/workspace";
import { PageAccessDenied } from "@/components/workspace/page-access-denied";
import { WorkspacePageClient } from "@/components/workspace/workspace-page-client";
import { WorkspacePageLayout } from "@/components/workspace/workspace-page-layout";
import { DatabaseRowDetail } from "@/components/workspace/database-row-detail";
import { resolvePageId } from "@/lib/utils/page-slug";
import { resolveWorkspaceOrg } from "@/lib/workspace/active-org";

// Workspace page route — clean URL (/workspace/<page-slug>) with the breadcrumb
// header + favorite star + teamspace selector. Org + identity are resolved from
// the session (signed-in user's own org, or the staging QA Tester demo).
interface PageProps {
  params: Promise<{ pageId: string }>;
}

export default async function WorkspaceDetailPage({ params }: PageProps) {
  const { pageId: segment } = await params;
  const pageId = resolvePageId(segment);
  if (!pageId) notFound();

  const { id: orgId, slug: orgSlug, user } = await resolveWorkspaceOrg();
  const currentUserId = user?.id ?? "";
  const currentUserName = user?.name ?? "";

  const [page, ancestors, favorited, favorites, teamspaces, treePages] =
    await Promise.all([
      getWorkspacePage(pageId, orgId),
      getPageAncestors(pageId, orgId),
      isPageFavorited(pageId),
      getFavoritePages(orgId),
      getTeamspaces(orgId),
      getWorkspaceTree(orgId),
    ]);
  if (!page) {
    // getWorkspacePage returns null for BOTH "no such page" and "exists but
    // you're not allowed". Distinguish them: if the row exists in this org the
    // viewer just lacks access (most often a stray they don't own) → show a
    // friendly access-denied page instead of a bare 404.
    const probe = await workspacePageExists(pageId, orgId);
    if (probe.exists) return <PageAccessDenied orphan={probe.isOrphan} />;
    notFound();
  }

  // Ancestors come depth-ascending (self first); reverse so the breadcrumb
  // reads root → … → current.
  const breadcrumbs = ancestors
    .slice()
    .reverse()
    .map((a) => ({ id: a.id, title: a.title, icon: a.icon }));

  const favoritesForHeader = favorites.map((f) => ({
    id: f.id,
    title: f.title,
    icon: f.icon,
    page_type: f.page_type,
  }));

  // Build the teamspace tree (each with its top-level pages) for the header's
  // teamspace selector — otherwise it reads "No teamspaces yet".
  const topLevel = treePages.filter(
    (p) => !p.parent_id && !p.is_archived && p.page_type !== "database_row",
  );
  const pagesByTeamspace = new Map<
    string | null,
    { id: string; title: string; page_type: string; icon: string | null }[]
  >();
  for (const p of topLevel) {
    const key = p.teamspace_id ?? null;
    const bucket = pagesByTeamspace.get(key) ?? [];
    bucket.push({ id: p.id, title: p.title, page_type: p.page_type, icon: p.icon });
    pagesByTeamspace.set(key, bucket);
  }
  const privatePages = pagesByTeamspace.get(null) ?? [];
  const teamspaceTree = [
    ...teamspaces.map((t) => ({
      id: t.id as string,
      name: t.name,
      icon: t.icon,
      pages: pagesByTeamspace.get(t.id) ?? [],
    })),
    ...(privatePages.length > 0
      ? [{ id: null as null, name: "Private", icon: null, pages: privatePages }]
      : []),
  ];
  const rootTeamspaceId = ancestors[0]?.teamspace_id ?? null;
  const currentTeamspace =
    teamspaceTree.find((t) => t.id === rootTeamspaceId) ??
    teamspaceTree.find((t) => t.id === null) ??
    null;
  const currentTeamspaceName = currentTeamspace?.name ?? "Workspace";
  const currentTeamspaceIcon = currentTeamspace?.icon ?? null;

  const layoutProps = {
    orgSlug,
    pageId,
    pageIcon: page.icon,
    pageType: page.page_type,
    breadcrumbs,
    teamspaces: teamspaceTree,
    currentTeamspaceName,
    currentTeamspaceIcon,
    currentTeamspaceId: rootTeamspaceId,
    currentUserId,
    favorites: favoritesForHeader,
    isFavorited: favorited,
    isLocked: page.is_locked ?? false,
    customize: page.customize ?? null,
  };

  // ── Database row: opening a row in a database renders the row-detail view
  // (its property values + body), not a plain page. ────────────────────────────
  if (page.page_type === "database_row" && page.parent_id) {
    const [
      properties,
      rowValues,
      subpages,
      threadsState,
      commentCount,
      templates,
      backlinks,
      people,
    ] = await Promise.all([
      getDatabaseProperties(page.parent_id),
      getRowValues(pageId),
      getRowSubpages(pageId),
      getThreadsState(pageId),
      getPageCommentCount(pageId),
      getDatabaseTemplates(page.parent_id, orgId),
      getPageBacklinks(pageId),
      // Org members for the person-property picker (assignees). Cached
      // (tag "people", 300s) + request-memoized, so this rides the same
      // parallel batch with no extra cross-region latency.
      getOrgPeople(orgId),
    ]);

    return (
      <WorkspacePageLayout {...layoutProps}>
        <DatabaseRowDetail
          page={page}
          properties={properties}
          values={rowValues}
          subpages={subpages}
          people={people}
          orgSlug={orgSlug}
          currentUserId={currentUserId}
          currentUserName={currentUserName}
          initialThreadsState={threadsState}
          commentCount={commentCount}
          templates={templates}
          backlinks={backlinks}
        />
      </WorkspacePageLayout>
    );
  }

  // ── Database page: the table/board/calendar needs its properties, rows and
  // views; without them the database renders empty. ───────────────────────────
  if (page.page_type === "database") {
    const [properties, rowsData, views, allChildren, templates, people] =
      await Promise.all([
        getDatabaseProperties(pageId),
        // Fast first paint: only the first 100 rows block SSR. If the database
        // has more, the client pulls the full set in the background.
        getDatabaseRowsFirstPage(pageId, 100),
        getDatabaseViews(pageId),
        getWorkspaceChildren(pageId),
        getDatabaseTemplates(pageId, orgId),
        // Org members for the person-property picker (table/board/calendar
        // assignee cells). Cached + memoized → no extra cross-region hop.
        getOrgPeople(orgId),
      ]);
    const childPages = allChildren.filter((p) => p.page_type === "page");

    return (
      <WorkspacePageLayout {...layoutProps}>
        <WorkspacePageClient
          page={page}
          properties={properties}
          rows={rowsData.rows}
          values={rowsData.values}
          rowsComplete={rowsData.complete}
          views={views}
          childPages={childPages}
          people={people}
          orgSlug={orgSlug}
          breadcrumbs={breadcrumbs}
          currentUserId={currentUserId}
          currentUserName={currentUserName}
          initialThreadsState={null}
          commentCount={0}
          workspacePages={[]}
          templates={templates}
          backlinks={[]}
        />
      </WorkspacePageLayout>
    );
  }

  // ── Regular page ────────────────────────────────────────────────────────────
  return (
    <WorkspacePageLayout {...layoutProps}>
      <WorkspacePageClient
        page={page}
        orgSlug={orgSlug}
        breadcrumbs={breadcrumbs}
        currentUserId={currentUserId}
        currentUserName={currentUserName}
      />
    </WorkspacePageLayout>
  );
}
