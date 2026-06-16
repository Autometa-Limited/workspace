import { getTrashedPages } from "@/lib/actions/workspace";
import { TrashClient } from "@/components/workspace/trash-client";

export default async function TrashPage() {
  const pages = await getTrashedPages();
  return <TrashClient pages={pages} orgSlug="staging" />;
}
