"use client";

// Focus-safe dropdown for use INSIDE the inline-database embed (which lives in
// the ProseMirror/BlockNote editor).
//
// Radix menus/popovers open on pointerdown and grab focus (focus trap +
// auto-focus of the panel). When the trigger is inside the contentEditable
// editor, that focus grab blurs the editor and makes ProseMirror reset its
// selection — the page scrolls to the top, the embed's node view is recreated
// (remounting the table), and the menu never actually opens. Radix can't avoid
// this here: it opens on pointerdown and bails if pointerdown is
// defaultPrevented, so we can't both keep editor focus AND open a Radix menu.
//
// This menu opens on CLICK instead, which lets the trigger call preventDefault
// on pointer/mouse-down so DOM focus never leaves the editor. The panel is a
// plain positioned element (portaled to the body, no focus trap) that also
// keeps focus on pointer-down. Net effect: clicking a column header / "+"
// button opens the menu in place, exactly like on the full database page.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

const MenuCloseContext = createContext<(() => void) | null>(null);

/** Keep the editor's selection: stop the browser from moving focus to the
 *  clicked element on pointer/mouse-down. onClick still fires. */
const keepEditorFocus = (e: { preventDefault: () => void }) => e.preventDefault();

export function EmbedSafeMenu({
  trigger,
  children,
  align = "start",
  contentClassName,
}: {
  trigger: ReactNode;
  children: ReactNode;
  align?: "start" | "end";
  contentClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    right: number;
  } | null>(null);

  const place = useCallback(() => {
    const t = triggerRef.current;
    if (!t) return;
    // The wrapper span uses `display: contents`, which has no box of its own and
    // returns an empty (0,0) rect — that would pin the panel to the top-left of
    // the page. Measure the real trigger element (the button) inside it instead.
    const anchor = (t.firstElementChild as HTMLElement | null) ?? t;
    const r = anchor.getBoundingClientRect();
    setCoords({
      top: r.bottom + 4,
      left: r.left,
      right: window.innerWidth - r.right,
    });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const tgt = e.target as Node;
      if (panelRef.current?.contains(tgt)) return;
      if (triggerRef.current?.contains(tgt)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const reposition = () => place();
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [open, place]);

  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <span
        ref={triggerRef}
        className="contents"
        onPointerDown={keepEditorFocus}
        onMouseDown={keepEditorFocus}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        {trigger}
      </span>
      {open && coords
        ? createPortal(
            <div
              ref={panelRef}
              role="menu"
              style={{
                position: "fixed",
                top: coords.top,
                ...(align === "end"
                  ? { right: coords.right }
                  : { left: coords.left }),
                zIndex: 60,
              }}
              onPointerDown={keepEditorFocus}
              onMouseDown={keepEditorFocus}
              className={cn(
                "min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md",
                contentClassName,
              )}
            >
              <MenuCloseContext.Provider value={close}>
                {children}
              </MenuCloseContext.Provider>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export function EmbedSafeMenuItem({
  children,
  onSelect,
  disabled,
  closeOnSelect = true,
  className,
}: {
  children: ReactNode;
  onSelect?: () => void;
  disabled?: boolean;
  closeOnSelect?: boolean;
  className?: string;
}) {
  const close = useContext(MenuCloseContext);
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.();
        if (closeOnSelect) close?.();
      }}
      className={cn(
        "relative flex w-full cursor-pointer select-none items-center rounded-sm px-2 py-1.5 text-left text-sm outline-none hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function EmbedSafeMenuSeparator() {
  return <div role="separator" className="-mx-1 my-1 h-px bg-muted" />;
}

/** Inline-expandable submenu: clicking the label toggles a nested, indented
 *  list below it. Avoids a second floating layer (and its own positioning /
 *  outside-click handling) while keeping the menu fully focus-safe. */
export function EmbedSafeSubMenu({
  label,
  children,
  defaultOpen = false,
}: {
  label: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultOpen);
  return (
    <div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setExpanded((x) => !x);
        }}
        className="relative flex w-full cursor-pointer select-none items-center justify-between rounded-sm px-2 py-1.5 text-left text-sm outline-none hover:bg-accent hover:text-accent-foreground"
      >
        <span className="flex items-center">{label}</span>
        <span className="ml-2 text-xs text-muted-foreground">
          {expanded ? "▾" : "▸"}
        </span>
      </button>
      {expanded ? <div className="ml-3 border-l pl-1">{children}</div> : null}
    </div>
  );
}
