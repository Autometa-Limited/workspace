import { notFound } from "next/navigation";
import {
  getWorkspacePage,
  getPageAncestors,
  getFavoritePages,
} from "@/lib/data/workspace";
import { isPageFavorited } from "@/lib/actions/workspace";
import { WorkspacePageClient } from "@/components/workspace/workspace-page-client";
import { WorkspacePageLayout } from "@/components/workspace/workspace-page-layout";
import { resolvePageId } from "@/lib/utils/page-slug";

// No-login test page route — clean URL (/workspace/<page-slug>) with the
// breadcrumb header + favorite star. Identity is the fixed staging QA Tester.
const STAGING_ORG_ID = "9ee90cf8-5895-4694-8e3f-cacd63ee727b";
const TEST_USER = { id: "0a60e74f-5663-4203-b182-d5ed510606c0", name: "QA Tester" };

interface PageProps {
  params: Promise<{ pageId: string }>;
}

export default async function WorkspaceDetailPage({ params }: PageProps) {
  const { pageId: segment } = await params;
  const pageId = resolvePageId(segment);
  if (!pageId) notFound();

  const [page, ancestors, favorited, favorites] = await Promise.all([
    getWorkspacePage(pageId, STAGING_ORG_ID),
    getPageAncestors(pageId, STAGING_ORG_ID),
    isPageFavorited(pageId),
    getFavoritePages(STAGING_ORG_ID),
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

  return (
    <WorkspacePageLayout
      orgSlug="staging"
      pageId={pageId}
      pageIcon={page.icon}
      pageType={page.page_type}
      breadcrumbs={breadcrumbs}
      currentUserId={TEST_USER.id}
      favorites={favoritesForHeader}
      isFavorited={favorited}
      isLocked={page.is_locked ?? false}
      customize={page.customize ?? null}
    >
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
