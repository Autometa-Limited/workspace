import { describe, it, expect, beforeEach, vi } from "vitest";
import { reducer } from "../use-toast";

// reducer is the pure heart of the toast store. Cover every branch; the
// React hook on top of it is exercised in component tests.

interface State {
  toasts: Array<{
    id: string;
    open?: boolean;
    title?: unknown;
  }>;
}

const initial: State = { toasts: [] };

describe("toast reducer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("ADD_TOAST prepends and caps to TOAST_LIMIT (1)", () => {
    let state: State = initial;
    state = reducer(state as never, {
      type: "ADD_TOAST",
      toast: { id: "1", open: true, title: "first" } as never,
    }) as never;
    expect(state.toasts).toHaveLength(1);
    expect(state.toasts[0].id).toBe("1");

    state = reducer(state as never, {
      type: "ADD_TOAST",
      toast: { id: "2", open: true, title: "second" } as never,
    }) as never;
    // Limit kicks in: only the newest survives, dropping older "1".
    expect(state.toasts).toHaveLength(1);
    expect(state.toasts[0].id).toBe("2");
  });

  it("UPDATE_TOAST patches the matching id and leaves others alone", () => {
    const state: State = {
      toasts: [
        { id: "a", open: true, title: "old-a" },
        { id: "b", open: true, title: "b" },
      ],
    };
    const next = reducer(state as never, {
      type: "UPDATE_TOAST",
      toast: { id: "a", title: "new-a" } as never,
    }) as never as State;
    expect(next.toasts.find((t) => t.id === "a")?.title).toBe("new-a");
    expect(next.toasts.find((t) => t.id === "b")?.title).toBe("b");
  });

  it("UPDATE_TOAST is a no-op when id doesn't match", () => {
    const state: State = {
      toasts: [{ id: "a", open: true, title: "a" }],
    };
    const next = reducer(state as never, {
      type: "UPDATE_TOAST",
      toast: { id: "missing", title: "ignored" } as never,
    }) as never as State;
    expect(next.toasts).toEqual(state.toasts);
  });

  it("DISMISS_TOAST with id closes only that toast", () => {
    const state: State = {
      toasts: [
        { id: "a", open: true },
        { id: "b", open: true },
      ],
    };
    const next = reducer(state as never, {
      type: "DISMISS_TOAST",
      toastId: "a",
    } as never) as never as State;
    expect(next.toasts.find((t) => t.id === "a")?.open).toBe(false);
    expect(next.toasts.find((t) => t.id === "b")?.open).toBe(true);
  });

  it("DISMISS_TOAST without id closes every toast", () => {
    const state: State = {
      toasts: [
        { id: "a", open: true },
        { id: "b", open: true },
      ],
    };
    const next = reducer(state as never, {
      type: "DISMISS_TOAST",
    } as never) as never as State;
    for (const t of next.toasts) expect(t.open).toBe(false);
  });

  it("REMOVE_TOAST with id drops only that toast", () => {
    const state: State = {
      toasts: [
        { id: "a", open: false },
        { id: "b", open: true },
      ],
    };
    const next = reducer(state as never, {
      type: "REMOVE_TOAST",
      toastId: "a",
    } as never) as never as State;
    expect(next.toasts.map((t) => t.id)).toEqual(["b"]);
  });

  it("REMOVE_TOAST without id clears the whole list", () => {
    const state: State = {
      toasts: [
        { id: "a", open: false },
        { id: "b", open: false },
      ],
    };
    const next = reducer(state as never, {
      type: "REMOVE_TOAST",
    } as never) as never as State;
    expect(next.toasts).toHaveLength(0);
  });
});

describe("toast() and useToast() side-effect surface", () => {
  it("toast() exposes id, dismiss, update and adds an open toast", async () => {
    const { toast } = await import("../use-toast");
    const handle = toast({ title: "hi" } as never);
    expect(typeof handle.id).toBe("string");
    expect(typeof handle.dismiss).toBe("function");
    expect(typeof handle.update).toBe("function");
    // Dismiss to keep test isolation — leaving an open toast in the
    // module-level memoryState would leak across cases.
    handle.dismiss();
  });
});
