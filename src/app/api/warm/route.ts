import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";

// Cold-start warmer. A serverless function that has been idle for a few minutes
// pays a cold start on the next request: the runtime boots AND the first DB
// connection re-opens across the Tokyo (hnd1) ↔ Supabase link (TLS + pool warm-
// up). That first-hit-after-idle is the slow path users feel, even though warm
// loads score ~97 on Lighthouse.
//
// A scheduled ping every few minutes keeps one instance + its DB pool warm so
// real users land on the warm path. The query is deliberately tiny (one id from
// a small table) — it exercises the function boot AND the DB round-trip without
// touching real data.
//
// NOTE: Vercel's Fluid Compute (project setting) is the preferred fix — it
// reuses warm instances natively and makes this cron largely redundant. This
// route is the plan-independent fallback. Cron is wired in vercel.json; it needs
// a plan that allows sub-daily cron (Pro+). On Hobby (daily-only cron), rely on
// Fluid Compute instead. See audit/COLD-START-2026-06-19.md.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Pin the warmer to the same region as the app so it warms the instance users hit.
export const preferredRegion = ["hnd1"];

export async function GET(request: Request) {
  // Optional guard: if CRON_SECRET is set, only honour Vercel's authenticated
  // cron invocation. Left open when unset so the route works zero-config.
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ ok: false }, { status: 401 });
    }
  }

  const startedAt = performance.now();
  let dbOk = false;
  try {
    const supabase = await createAdminClient();
    // Cheapest possible round-trip that opens a real pooled connection.
    const { error } = await supabase
      .from("workspace_teamspaces")
      .select("id")
      .limit(1);
    dbOk = !error;
  } catch {
    dbOk = false;
  }

  const ms = Math.round(performance.now() - startedAt);
  // No-store so the ping always actually executes (never served from any cache).
  return NextResponse.json(
    { ok: true, dbOk, ms },
    { headers: { "Cache-Control": "no-store" } },
  );
}
