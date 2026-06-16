import { getAllOrgTemplatesDetailed } from "@/lib/actions/workspace";
import { resolveWorkspaceOrg } from "@/lib/workspace/active-org";
import { TemplatesClient } from "./templates-client";

export default async function TemplatesPage() {
  const { slug: orgSlug } = await resolveWorkspaceOrg();
  const templates = await getAllOrgTemplatesDetailed();
  return <TemplatesClient templates={templates} orgSlug={orgSlug} />;
}
