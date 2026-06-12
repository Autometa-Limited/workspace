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
}

const GlobalLoadingContext = createContext<LoadingApi>({
  start: () => {},
  done: () => {},
  withLoading: (p) => p,
});

export function useGlobalLoading(): LoadingApi {
  return useContext(GlobalLoadingContext);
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
    <GlobalLoadingContext.Provider value={{ start, done, withLoading }}>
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
