import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/server";

// No-login test home: open the first workspace page directly (staging DB).
const STAGING_ORG_ID = "9ee90cf8-5895-4694-8e3f-cacd63ee727b";

export default async function Home() {
  const supabase = await createAdminClient();
  const { data } = await supabase
    .from("workspace_pages")
    .select("id")
    .eq("org_id", STAGING_ORG_ID)
    .is("archived_at", null)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (data?.id) redirect(`/p/${data.id}`);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-8">
      <h1 className="text-2xl font-semibold">Workspace</h1>
      <p className="text-muted-foreground">No workspace pages yet.</p>
    </main>
  );
}
