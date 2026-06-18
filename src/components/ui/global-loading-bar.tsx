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
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

interface LoadingApi {
  start: () => void;
  done: () => void;
  withLoading: <T>(p: Promise<T>) => Promise<T>;
}

// Two contexts on purpose:
//   - Actions ({start,done,withLoading}) is memoized + stable, so the many
//     useGlobalLoading() consumers never re-render when the bar flips.
//   - Visible is its own context, read only by <GlobalLoadingBar/>.
const GlobalLoadingActionsContext = createContext<LoadingApi>({
  start: () => {},
  done: () => {},
  withLoading: (p) => p,
});
const GlobalLoadingVisibleContext = createContext<boolean>(false);

export function useGlobalLoading(): LoadingApi {
  return useContext(GlobalLoadingActionsContext);
}

/**
 * The visual top progress bar. Rendered SEPARATELY from the provider so it can
 * live inside the themed workspace wrapper and inherit the active theme's
 * --primary (e.g. green) — at the app root it would only ever see the base
 * palette. Uses the semantic `bg-primary` token so it tracks whatever theme is
 * active instead of a hardcoded colour that vanished on dark backgrounds.
 */
export function GlobalLoadingBar() {
  const visible = useContext(GlobalLoadingVisibleContext);
  return (
    <div
      aria-hidden
      className={cn(
        "fixed top-0 left-0 right-0 h-1.5 z-[9999] pointer-events-none overflow-hidden",
        visible ? "opacity-100" : "opacity-0",
        "transition-opacity duration-200",
      )}
    >
      <div className="h-full w-2/5 bg-primary shadow-[0_0_10px_2px_hsl(var(--primary)/0.6)] animate-[loading-bar_1.2s_ease-in-out_infinite]" />
    </div>
  );
}

// Fetches that should NOT light up the bar — background prefetches and
// Next.js-internal RSC fetches the user didn't consciously initiate.
function isSilentFetch(input: RequestInfo | URL, init?: RequestInit): boolean {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;

  if (url.includes("/_next/") || url.includes("/__nextjs_")) return true;

  // Avoid allocating a Headers object on every fetch — most calls pass none.
  const rawHeaders =
    init?.headers ?? (input instanceof Request ? input.headers : undefined);
  if (!rawHeaders) return false;
  const headers =
    rawHeaders instanceof Headers ? rawHeaders : new Headers(rawHeaders);
  if (headers.get("next-router-prefetch") === "1") return true;
  if (headers.get("purpose") === "prefetch") return true;
  return false;
}

// Marker on the patched fetch so we never double-wrap (Strict Mode double
// mount, or another library also patching fetch).
const FETCH_PATCHED = "__autometaNetworkActivityPatched";

export function GlobalLoadingProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const [visible, setVisible] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pathname = usePathname();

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

  // Hard-reset on route change. Long-running ops registered on the old route
  // are no longer relevant once navigated, and stuck counts (start() never
  // paired with done()) self-clear here.
  useEffect(() => {
    setCount(0);
    setVisible(false);
  }, [pathname]);

  const start = useCallback(() => setCount((c) => c + 1), []);
  const done = useCallback(() => setCount((c) => (c > 0 ? c - 1 : 0)), []);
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

  // Stable actions object so consumers don't re-render on every count change.
  const api = useMemo<LoadingApi>(
    () => ({ start, done, withLoading }),
    [start, done, withLoading],
  );

  // ---------------------------------------------------------------------------
  // Automatic triggers — light the bar up for ANY user-initiated network
  // activity, not just opt-in withLoading() call sites:
  //   1. window.fetch  — every browser request (REST, Supabase, Liveblocks…).
  //   2. Anchor clicks — internal <a>/<Link> navigations.
  //   3. Form submits  — <form action={serverAction}> and classic POSTs.
  // All share the same start()/done() counter, so opt-in callers still work.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (typeof window === "undefined") return;

    // 1. Patch window.fetch.
    const original = window.fetch;
    let didPatch = false;
    if (!(FETCH_PATCHED in original)) {
      const patched: typeof fetch = async (input, init) => {
        if (isSilentFetch(input, init)) return original(input, init);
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

    // 2. Internal anchor clicks.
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
      const target = e.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:")) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      if (/^[a-z]+:\/\//i.test(href)) {
        try {
          if (new URL(href).origin !== window.location.origin) return;
        } catch {
          return;
        }
      }
      start();
      // Safety net: if the click doesn't actually change the route, the
      // route-reset effect won't fire — don't leak the counter forever.
      window.setTimeout(done, 5000);
    };

    // 3. Form submits (server actions don't surface a "done" event).
    const onSubmit = (e: SubmitEvent) => {
      if (e.defaultPrevented) return;
      start();
      window.setTimeout(done, 8000);
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);

    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      if (didPatch) {
        const current = window.fetch as typeof fetch & {
          [FETCH_PATCHED]?: boolean;
        };
        // Only restore if our patch is still the active one; if a later patch
        // wrapped ours, leave the chain intact rather than orphan it.
        if (current[FETCH_PATCHED]) window.fetch = original;
      }
    };
  }, [start, done]);

  return (
    <GlobalLoadingActionsContext.Provider value={api}>
      <GlobalLoadingVisibleContext.Provider value={visible}>
        {/* The visual bar renders via <GlobalLoadingBar /> inside the themed
            workspace wrapper so it picks up the active theme's --primary. */}
        {children}
      </GlobalLoadingVisibleContext.Provider>
    </GlobalLoadingActionsContext.Provider>
  );
}
