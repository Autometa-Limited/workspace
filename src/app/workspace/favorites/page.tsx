import { getFavoritePages } from "@/lib/data/workspace";
import { FavoritesClient } from "@/components/workspace/favorites-client";

const STAGING_ORG_ID = "9ee90cf8-5895-4694-8e3f-cacd63ee727b";

export default async function FavoritesPage() {
  const pages = await getFavoritePages(STAGING_ORG_ID);
  return <FavoritesClient pages={pages} orgSlug="staging" />;
}
