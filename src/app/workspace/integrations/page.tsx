import { getApiKeys } from "@/lib/actions/api-keys";
import { IntegrationsClient } from "./integrations-client";

export default async function IntegrationsPage() {
  const apiKeys = await getApiKeys();
  return <IntegrationsClient apiKeys={apiKeys} />;
}
