"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

interface LoadingApi {
  start: () => void;
  done: () => void;
  withLoading: <T>(p: Promise<T>) => Promise<T>;
}

const GlobalLoadingContext = createContext<LoadingApi>({
  start: () => {},
  done: () => {},
  withLoading: (p) => p,
});

export function useGlobalLoading(): LoadingApi {
  return useContext(GlobalLoadingContext);
}

// Fetches that should NOT light up the bar — background prefetches and
// Next.js-internal RSC fetches that the user did not consciously initiate.
function isSilentFetch(input: RequestInfo | URL, init?: RequestInit): boolean {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;

  if (url.includes("/_next/") || url.includes("/__nextjs_")) return true;

  // Avoid allocating a Headers object on every fetch — most calls pass no
  // headers at all, and the silent-fetch check is on a hot path.
  const rawHeaders =
    init?.headers ?? (input instanceof Request ? input.headers : undefined);
  if (!rawHeaders) return false;
  const headers =
    rawHeaders instanceof Headers ? rawHeaders : new Headers(rawHeaders);
  if (headers.get("next-router-prefetch") === "1") return true;
  if (headers.get("purpose") === "prefetch") return true;
  return false;
}

// Marker we set on the patched fetch so we never double-wrap (e.g. React
// Strict Mode double-mount, or some other library also patching fetch).
const FETCH_PATCHED = "__autometaNetworkActivityPatched";

export function GlobalLoadingProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const [visible, setVisible] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Visibility lags `count > 0` on both edges:
  //   - 80ms fade-IN delay so sub-100ms fetches don't cause a flash.
  //   - 250ms fade-OUT after the last promise settles so the bar exits cleanly.
  useEffect(() => {
    if (count > 0) {
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
      if (!visible && !showTimer.current) {
        showTimer.current = setTimeout(() => {
          setVisible(true);
          showTimer.current = null;
        }, 80);
      }
    } else {
      if (showTimer.current) {
        clearTimeout(showTimer.current);
        showTimer.current = null;
      }
      if (visible && !hideTimer.current) {
        hideTimer.current = setTimeout(() => {
          setVisible(false);
          hideTimer.current = null;
        }, 250);
      }
    }
    return () => {
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
      if (showTimer.current) {
        clearTimeout(showTimer.current);
        showTimer.current = null;
      }
    };
  }, [count, visible]);

  // Hard-reset on route change. Long-running operations registered on the
  // old route are no longer relevant once the user has navigated, and
  // stuck counts (start() never paired with done()) self-clear here. Watching
  // searchParams too means query-only nav (?tab=…) also clears.
  useEffect(() => {
    setCount(0);
    setVisible(false);
  }, [pathname, searchParams]);

  const start = useCallback(() => setCount((c) => c + 1), []);
  const done = useCallback(
    () => setCount((c) => (c > 0 ? c - 1 : 0)),
    [],
  );
  const withLoading = useCallback(
    async <T,>(p: Promise<T>): Promise<T> => {
      setCount((c) => c + 1);
      try {
        return await p;
      } finally {
        setCount((c) => (c > 0 ? c - 1 : 0));
      }
    },
    [],
  );

  // Stable context value so we don't re-render every useGlobalLoading()
  // consumer on every count change. start/done/withLoading are useCallback'd
  // with empty deps, so this memo never recomputes.
  const api = useMemo<LoadingApi>(
    () => ({ start, done, withLoading }),
    [start, done, withLoading],
  );

  // ---------------------------------------------------------------------------
  // Automatic triggers — make the bar light up for ANY user-initiated network
  // activity, not just call sites that opted in via withLoading().
  //
  // Three sources are covered:
  //   1. window.fetch  — every browser-side request (REST APIs, Supabase,
  //      Liveblocks REST, Ask-AI, etc.).
  //   2. Anchor clicks — internal <a>/<Link> navigations, so the bar shows
  //      from the moment of click until the new route's RSC payload arrives
  //      (covered both by the fetch patch AND the pathname-change reset).
  //   3. Form submits  — covers <form action={serverAction}> and any classic
  //      form POST that triggers a navigation.
  //
  // Each trigger uses the same start()/done() pair, so the existing opt-in
  // callers still work and just add to the same counter.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (typeof window === "undefined") return;

    // --- 1. Patch window.fetch ---------------------------------------------
    const original = window.fetch;
    let didPatch = false;
    if (!(FETCH_PATCHED in original)) {
      const patched: typeof fetch = async (input, init) => {
        if (isSilentFetch(input, init)) {
          return original(input, init);
        }
        start();
        try {
          return await original(input, init);
        } finally {
          done();
        }
      };
      Object.defineProperty(patched, FETCH_PATCHED, { value: true });
      window.fetch = patched;
      didPatch = true;
    }

    // --- 2. Internal anchor clicks ----------------------------------------
    // We can't reliably intercept router.push(), but the vast majority of
    // navigation is via <Link>/<a>. The RSC fetch the navigation triggers
    // also hits our patched fetch (so count = 2 briefly), and the route-
    // change effect above resets to 0 when the new route mounts.
    const onClick = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }
      // Click fires for non-Element targets (e.g. text nodes inside SVGs in
      // some browsers); guard before calling closest() on the hot path.
      const target = e.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:")) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      // Skip external links — those leave the SPA; the browser shows its
      // own progress UI.
      if (/^[a-z]+:\/\//i.test(href)) {
        try {
          if (new URL(href).origin !== window.location.origin) return;
        } catch {
          return;
        }
      }
      start();
      // Safety net: if the click doesn't actually change the route (same-url
      // links, prevented downstream, etc.) the route-reset effect won't
      // fire, so make sure we don't leak the counter forever.
      window.setTimeout(done, 5000);
    };

    // --- 3. Form submits --------------------------------------------------
    const onSubmit = (e: SubmitEvent) => {
      if (e.defaultPrevented) return;
      start();
      // Server-action submits don't surface a "done" event we can listen for
      // from outside React. Most complete in under a second; cap at 8s so a
      // hung action can't pin the bar forever. Fast actions still trigger a
      // re-render / route refresh which clears the counter immediately.
      window.setTimeout(done, 8000);
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);

    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      if (didPatch && window.fetch !== original) {
        // Only restore if our patch is still the active one. If a later
        // patch wrapped ours, leave the chain intact rather than orphan it.
        const current = window.fetch as typeof fetch & {
          [FETCH_PATCHED]?: boolean;
        };
        if (current[FETCH_PATCHED]) window.fetch = original;
      } else if (didPatch) {
        window.fetch = original;
      }
    };
  }, [start, done]);

  return (
    <GlobalLoadingContext.Provider value={api}>
      <div
        aria-hidden
        className={cn(
          "fixed top-0 left-0 right-0 h-1.5 z-[9999] pointer-events-none overflow-hidden",
          visible ? "opacity-100" : "opacity-0",
          "transition-opacity duration-200",
        )}
      >
        {/* High-contrast sweep that stays visible on either theme: near-black
            on a light background, vivid orange on a dark one — with a matching
            glow so it never blends into the header. */}
        <div className="h-full w-2/5 bg-neutral-900 dark:bg-orange-500 shadow-[0_0_8px_2px_rgba(0,0,0,0.5)] dark:shadow-[0_0_10px_2px_rgba(249,115,22,0.65)] animate-[loading-bar_1.2s_ease-in-out_infinite]" />
      </div>
      {children}
    </GlobalLoadingContext.Provider>
  );
}
