"use client";

// Reusable, themed confirm dialog for the workspace. Replaces the native
// browser `window.confirm()` ("localhost:3000 says…") box with a shadcn
// AlertDialog that respects the workspace theme tokens.
//
// Usage:
//   const confirm = useConfirm();
//   if (!(await confirm({ title: "Delete?", destructive: true }))) return;
//
// One <ConfirmProvider> mounts a single AlertDialog at the workspace layout
// root; every descendant calls useConfirm() to open it. The pending promise's
// resolver lives in state so confirm/cancel/dismiss settle the awaited boolean.

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** When true the action button uses the destructive variant. */
  destructive?: boolean;
}

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  // The resolver for the in-flight confirm() promise. Held in a ref so
  // confirm/cancel handlers always settle the latest call without re-rendering
  // on every keystroke. Only one dialog is shown at a time — a new call while
  // one is open resolves the previous as `false` (dismissed).
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const settle = useCallback((value: boolean) => {
    resolverRef.current?.(value);
    resolverRef.current = null;
  }, []);

  const confirm = useCallback<ConfirmFn>(
    (next) => {
      // Resolve any previously-open dialog as cancelled before replacing it.
      settle(false);
      setOpts(next);
      setOpen(true);
      return new Promise<boolean>((resolve) => {
        resolverRef.current = resolve;
      });
    },
    [settle],
  );

  const handleOpenChange = useCallback(
    (next: boolean) => {
      setOpen(next);
      // Closing via overlay/Escape/Cancel without a confirm = false.
      if (!next) settle(false);
    },
    [settle],
  );

  const handleConfirm = useCallback(() => {
    settle(true);
    setOpen(false);
  }, [settle]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <AlertDialog open={open} onOpenChange={handleOpenChange}>
        <AlertDialogContent className="rounded-2xl border-border/70 sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-lg">
              {opts?.title}
            </AlertDialogTitle>
            {opts?.description && (
              <AlertDialogDescription className="text-sm leading-relaxed">
                {opts.description}
              </AlertDialogDescription>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            {/* Cancel = soft "dashed/stitched" outline (matches the home
                photo-frame look); Confirm = solid, theme-aligned. */}
            <AlertDialogCancel className="rounded-xl border-2 border-dashed border-border bg-transparent text-muted-foreground hover:border-foreground/40 hover:bg-muted hover:text-foreground">
              {opts?.cancelLabel ?? "Cancel"}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirm}
              className={cn(
                "rounded-xl",
                opts?.destructive &&
                  "bg-destructive text-destructive-foreground hover:bg-destructive/90 focus-visible:ring-destructive",
              )}
            >
              {opts?.confirmLabel ?? "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmContext.Provider>
  );
}

/**
 * Returns an async `confirm(opts)` that opens the shared themed dialog and
 * resolves `true` on confirm, `false` on cancel/dismiss. Must be called under
 * a <ConfirmProvider> (mounted in the workspace layout).
 */
export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error("useConfirm must be used within a ConfirmProvider");
  }
  return ctx;
}
