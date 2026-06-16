import { getFavoritePages } from "@/lib/data/workspace";
import { FavoritesClient } from "@/components/workspace/favorites-client";
import { resolveWorkspaceOrg } from "@/lib/workspace/active-org";

export default async function FavoritesPage() {
  const { id: orgId, slug: orgSlug } = await resolveWorkspaceOrg();
  const pages = await getFavoritePages(orgId);
  return <FavoritesClient pages={pages} orgSlug={orgSlug} />;
}
