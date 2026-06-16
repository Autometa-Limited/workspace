import { getTrashedPages } from "@/lib/actions/workspace";
import { TrashClient } from "@/components/workspace/trash-client";
import { resolveWorkspaceOrg } from "@/lib/workspace/active-org";

export default async function TrashPage() {
  const { slug: orgSlug } = await resolveWorkspaceOrg();
  const pages = await getTrashedPages();
  return <TrashClient pages={pages} orgSlug={orgSlug} />;
}
