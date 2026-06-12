import { notFound } from "next/navigation";
import { getWorkspacePage } from "@/lib/data/workspace";
import { WorkspacePageClient } from "@/components/workspace/workspace-page-client";

// No-login test route: open a workspace page directly against the staging DB.
// Identity is the fixed staging "QA Tester" (see liveblocks-auth + the
// getTestStagingUser fallback in lib/actions/user.ts). Replace with real routing
// + auth later.
const STAGING_ORG_ID = "9ee90cf8-5895-4694-8e3f-cacd63ee727b";
const TEST_USER = { id: "0a60e74f-5663-4203-b182-d5ed510606c0", name: "QA Tester" };

interface PageProps {
  params: Promise<{ pageId: string }>;
}

export default async function WorkspaceTestPage({ params }: PageProps) {
  const { pageId } = await params;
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
