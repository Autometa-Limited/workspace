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
} from "@/lib/data/workspace";
import {
  isPageFavorited,
  getRowValues,
  getThreadsState,
} from "@/lib/actions/workspace";
import { WorkspacePageClient } from "@/components/workspace/workspace-page-client";
import { WorkspacePageLayout } from "@/components/workspace/workspace-page-layout";
import { DatabaseRowDetail } from "@/components/workspace/database-row-detail";
import { resolvePageId } from "@/lib/utils/page-slug";

// No-login test page route — clean URL (/workspace/<page-slug>) with the
// breadcrumb header + favorite star + teamspace selector. Identity is the fixed
// staging QA Tester.
const STAGING_ORG_ID = "9ee90cf8-5895-4694-8e3f-cacd63ee727b";
const TEST_USER = { id: "0a60e74f-5663-4203-b182-d5ed510606c0", name: "QA Tester" };

interface PageProps {
  params: Promise<{ pageId: string }>;
}

export default async function WorkspaceDetailPage({ params }: PageProps) {
  const { pageId: segment } = await params;
  const pageId = resolvePageId(segment);
  if (!pageId) notFound();

  const [page, ancestors, favorited, favorites, teamspaces, treePages] =
    await Promise.all([
      getWorkspacePage(pageId, STAGING_ORG_ID),
      getPageAncestors(pageId, STAGING_ORG_ID),
      isPageFavorited(pageId),
      getFavoritePages(STAGING_ORG_ID),
      getTeamspaces(STAGING_ORG_ID),
      getWorkspaceTree(STAGING_ORG_ID),
    ]);
  if (!page) notFound();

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
    orgSlug: "staging",
    pageId,
    pageIcon: page.icon,
    pageType: page.page_type,
    breadcrumbs,
    teamspaces: teamspaceTree,
    currentTeamspaceName,
    currentTeamspaceIcon,
    currentUserId: TEST_USER.id,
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
    ] = await Promise.all([
      getDatabaseProperties(page.parent_id),
      getRowValues(pageId),
      getRowSubpages(pageId),
      getThreadsState(pageId),
      getPageCommentCount(pageId),
      getDatabaseTemplates(page.parent_id, STAGING_ORG_ID),
      getPageBacklinks(pageId),
    ]);

    return (
      <WorkspacePageLayout {...layoutProps}>
        <DatabaseRowDetail
          page={page}
          properties={properties}
          values={rowValues}
          subpages={subpages}
          people={[]}
          orgSlug="staging"
          currentUserId={TEST_USER.id}
          currentUserName={TEST_USER.name}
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
    const [properties, rowsData, views, allChildren, templates] =
      await Promise.all([
        getDatabaseProperties(pageId),
        getDatabaseRows(pageId),
        getDatabaseViews(pageId),
        getWorkspaceChildren(pageId),
        getDatabaseTemplates(pageId, STAGING_ORG_ID),
      ]);
    const childPages = allChildren.filter((p) => p.page_type === "page");

    return (
      <WorkspacePageLayout {...layoutProps}>
        <WorkspacePageClient
          page={page}
          properties={properties}
          rows={rowsData.rows}
          values={rowsData.values}
          views={views}
          childPages={childPages}
          orgSlug="staging"
          breadcrumbs={breadcrumbs}
          currentUserId={TEST_USER.id}
          currentUserName={TEST_USER.name}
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
        orgSlug="staging"
        breadcrumbs={breadcrumbs}
        currentUserId={TEST_USER.id}
        currentUserName={TEST_USER.name}
      />
    </WorkspacePageLayout>
  );
}
