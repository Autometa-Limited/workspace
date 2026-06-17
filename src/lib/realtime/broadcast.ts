import "server-only";

/**
 * Server-side Supabase Realtime broadcast.
 *
 * Used to push "this page changed" events to anonymous public share viewers
 * (/share/<token>) so they update in real time WITHOUT polling. We use the
 * Realtime HTTP broadcast endpoint rather than opening a WebSocket from the
 * server: it's a single fire-and-forget POST, needs no persistent connection,
 * and broadcast channels don't run table RLS, so an unauthenticated viewer can
 * still receive the event.
 *
 * Topic convention: `page-updates:<pageId>`. The /share route's live-refresh
 * client subscribes to exactly this topic for the page behind its token.
 *
 * Always best-effort: any failure (network, missing env) is swallowed so a
 * realtime hiccup never breaks the save path that triggered it.
 */

export function pageUpdatesTopic(pageId: string): string {
  return `page-updates:${pageId}`;
}

export async function broadcastPageUpdate(pageId: string): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !pageId) return;

  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        messages: [
          {
            topic: pageUpdatesTopic(pageId),
            event: "updated",
            payload: { pageId },
          },
        ],
      }),
      // Don't let a slow Realtime endpoint stall the save response.
      cache: "no-store",
    });
  } catch (err) {
    console.warn("[broadcastPageUpdate] failed (ignored):", err);
  }
}
