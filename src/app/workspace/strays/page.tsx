import { resolveWorkspaceOrg } from "@/lib/workspace/active-org";
import { listWorkspaceStrays } from "@/lib/data/strays";
import { StraysClient } from "@/components/workspace/strays-client";

// Built-in, per-workspace Strays surface. Lists orphaned / malformed
// entities captured in workspace_strays so they don't sit silently broken.
// Reachable directly and from the sidebar entry (which only shows when the
// unresolved count is > 0).
export default async function StraysPage() {
  const { id: orgId, slug: orgSlug, user } = await resolveWorkspaceOrg();
  // Members see only the strays they authored; owners see the whole org.
  const viewer = user ? { role: user.role, personId: user.id } : undefined;
  const strays = await listWorkspaceStrays(orgId, viewer);
  return <StraysClient strays={strays} orgSlug={orgSlug} />;
}
