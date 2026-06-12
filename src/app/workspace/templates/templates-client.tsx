"use client";

import dynamic from "next/dynamic";
import type { getAllOrgTemplatesDetailed } from "@/lib/actions/workspace";

type Templates = Awaited<ReturnType<typeof getAllOrgTemplatesDetailed>>;

// The templates UI mounts a BlockNote editor (in the create-template dialog),
// which touches `window` at import time and is not SSR-safe — load it client
// only.
const Inner = dynamic(
  () =>
    import("@/components/workspace/templates-management-client").then(
      (m) => m.TemplatesManagementClient,
    ),
  { ssr: false },
);

export function TemplatesClient(props: {
  templates: Templates;
  orgSlug: string;
}) {
  return <Inner {...props} />;
}
