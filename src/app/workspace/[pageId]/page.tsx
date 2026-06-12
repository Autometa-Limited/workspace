import { notFound } from "next/navigation";
import { getWorkspacePage } from "@/lib/data/workspace";
import { WorkspacePageClient } from "@/components/workspace/workspace-page-client";
import { resolvePageId } from "@/lib/utils/page-slug";

// No-login test page route — clean URL (/workspace/<page-slug>). Identity is the
// fixed staging QA Tester.
const STAGING_ORG_ID = "9ee90cf8-5895-4694-8e3f-cacd63ee727b";
const TEST_USER = { id: "0a60e74f-5663-4203-b182-d5ed510606c0", name: "QA Tester" };

interface PageProps {
  params: Promise<{ pageId: string }>;
}

export default async function WorkspaceDetailPage({ params }: PageProps) {
  const { pageId: segment } = await params;
  const pageId = resolvePageId(segment);
  if (!pageId) notFound();

  const page = await getWorkspacePage(pageId, STAGING_ORG_ID);
  if (!page) notFound();

  return (
    <div className="h-screen overflow-auto">
      <WorkspacePageClient
        page={page}
        orgSlug="staging"
        breadcrumbs={[]}
        currentUserId={TEST_USER.id}
        currentUserName={TEST_USER.name}
      />
    </div>
  );
}
