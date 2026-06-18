"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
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
  // Exposed so the visual bar can be rendered separately (inside the themed
  // workspace wrapper) from the provider, which lives at the app root.
  visible: boolean;
}

const GlobalLoadingContext = createContext<LoadingApi>({
  start: () => {},
  done: () => {},
  withLoading: (p) => p,
  visible: false,
});

export function useGlobalLoading(): LoadingApi {
  return useContext(GlobalLoadingContext);
}

/**
 * The visual top progress bar. Rendered SEPARATELY from the provider so it can
 * live inside the themed workspace wrapper and inherit the active theme's
 * --primary (e.g. green) — at the app root it would only ever see the base
 * palette. Uses the semantic `bg-primary` token so it tracks whatever theme is
 * active instead of a hardcoded colour that vanished on dark backgrounds.
 */
export function GlobalLoadingBar() {
  const { visible } = useGlobalLoading();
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

export function GlobalLoadingProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const [visible, setVisible] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pathname = usePathname();

  // Visibility is a 1-tick-delayed mirror of `count > 0` so the bar can
  // gracefully fade out after the last in-flight promise settles instead
  // of disappearing the instant the counter hits zero.
  useEffect(() => {
    if (count > 0) {
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
      setVisible(true);
    } else if (visible) {
      hideTimer.current = setTimeout(() => setVisible(false), 250);
    }
    return () => {
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
    };
  }, [count, visible]);

  // Hard-reset on route change. Long-running operations registered on the
  // old route are no longer relevant once the user has navigated, and
  // stuck counts (provider not paired with done()) self-clear here.
  useEffect(() => {
    setCount(0);
    setVisible(false);
  }, [pathname]);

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

  return (
    <GlobalLoadingContext.Provider value={{ start, done, withLoading, visible }}>
      {/* The visual bar is rendered via <GlobalLoadingBar /> inside the themed
          workspace wrapper so it picks up the active theme's --primary. */}
      {children}
    </GlobalLoadingContext.Provider>
  );
}
