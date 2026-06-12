import { getAllOrgTemplatesDetailed } from "@/lib/actions/workspace";
import { TemplatesClient } from "./templates-client";

export default async function TemplatesPage() {
  const templates = await getAllOrgTemplatesDetailed();
  return <TemplatesClient templates={templates} orgSlug="staging" />;
}
