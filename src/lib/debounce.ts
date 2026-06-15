/**
 * Trailing-edge debounce. Collapses a burst of calls into a single
 * invocation that fires `waitMs` after the last call, with the most
 * recent arguments.
 *
 * Used to keep per-keystroke editor work (full document-tree walks,
 * DOM scans) off the hot typing path — the heavy callback runs once
 * the user pauses instead of on every character.
 *
 * The returned function carries:
 *  - `cancel()` — drop any pending invocation (call on unmount/cleanup
 *    so a teardown doesn't fire a stale callback).
 *  - `flush()`  — run the pending invocation immediately, if any.
 */
export interface Debounced<A extends unknown[]> {
  (...args: A): void;
  cancel: () => void;
  flush: () => void;
}

export function debounce<A extends unknown[]>(
  fn: (...args: A) => void,
  waitMs: number,
): Debounced<A> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingArgs: A | null = null;

  const run = () => {
    timer = null;
    const args = pendingArgs;
    pendingArgs = null;
    if (args) fn(...args);
  };

  const debounced = ((...args: A) => {
    pendingArgs = args;
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, waitMs);
  }) as Debounced<A>;

  debounced.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    pendingArgs = null;
  };

  debounced.flush = () => {
    if (timer) {
      clearTimeout(timer);
      run();
    }
  };

  return debounced;
}
