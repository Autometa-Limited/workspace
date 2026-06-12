import { describe, it, expect, beforeEach } from "vitest";
import {
  registerPendingPageCreate,
  getPendingPageCreate,
} from "../pending-page-creates";

describe("pending-page-creates", () => {
  // Module state is shared — the registry persists between tests in
  // the same file. Re-using unique ids per test keeps them isolated
  // without needing a public reset.
  beforeEach(() => {
    // Sanity: a fresh id should not have a pending entry yet.
    expect(getPendingPageCreate(`nope-${Math.random()}`)).toBeUndefined();
  });

  it("get returns undefined for unknown id", () => {
    expect(getPendingPageCreate("never-registered")).toBeUndefined();
  });

  it("register makes get return the same promise", () => {
    const id = "reg-1";
    const p = new Promise(() => {}); // never settles
    registerPendingPageCreate(id, p);
    expect(getPendingPageCreate(id)).toBe(p);
  });

  it("auto-cleans entry after the promise resolves", async () => {
    const id = "reg-resolve";
    let resolve!: (v: string) => void;
    const p = new Promise<string>((r) => {
      resolve = r;
    });
    registerPendingPageCreate(id, p);
    expect(getPendingPageCreate(id)).toBe(p);

    resolve("done");
    await p;
    // One more tick for the .finally cleanup
    await Promise.resolve();

    expect(getPendingPageCreate(id)).toBeUndefined();
  });

  it("auto-cleans entry after the promise rejects", async () => {
    const id = "reg-reject";
    let reject!: (err: unknown) => void;
    const p = new Promise<string>((_, r) => {
      reject = r;
    });
    registerPendingPageCreate(id, p);
    expect(getPendingPageCreate(id)).toBe(p);

    reject(new Error("boom"));
    // Swallow the rejection so vitest doesn't fail the test on
    // unhandled rejection.
    await p.catch(() => undefined);
    await Promise.resolve();

    expect(getPendingPageCreate(id)).toBeUndefined();
  });

  it("re-registering same id with a new promise overwrites cleanly", async () => {
    const id = "reg-overwrite";
    let resolve1!: (v: string) => void;
    const p1 = new Promise<string>((r) => {
      resolve1 = r;
    });
    registerPendingPageCreate(id, p1);

    const p2 = new Promise(() => {}); // new pending
    registerPendingPageCreate(id, p2);
    expect(getPendingPageCreate(id)).toBe(p2);

    // Resolving p1 must not wipe p2 (cleanup checks identity)
    resolve1("done");
    await p1;
    await Promise.resolve();

    expect(getPendingPageCreate(id)).toBe(p2);
  });
});
