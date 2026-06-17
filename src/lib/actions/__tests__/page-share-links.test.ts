import { describe, it, expect, vi, beforeEach } from "vitest";
import { scryptSync } from "node:crypto";

// ---------------------------------------------------------------------------
// Module stubs.
//
// page-share-links.ts imports createAdminClient from "@/lib/supabase/server"
// and getCurrentUser from "@/lib/data/common" at module load. unlockSharedLink
// dynamically imports "next/headers" (cookies) inside the success path.
//
// Hoisted vi.fn() handles let each test control return values.
// ---------------------------------------------------------------------------
const h = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  getCurrentUser: vi.fn(),
  cookies: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: h.createAdminClient,
  createClient: vi.fn(),
}));

vi.mock("@/lib/data/common", () => ({
  getCurrentUser: h.getCurrentUser,
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

// getViewerAccessForPage lives in workspace.ts; not exercised here but stubbed
// so the (heavy) import graph stays cheap + side-effect free at load time.
vi.mock("../workspace", () => ({
  getViewerAccessForPage: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: h.cookies,
}));

import { verifySharedLinkPassword, unlockSharedLink } from "../page-share-links";

// scrypt params — MUST match page-share-links.ts.
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

function expectedHash(password: string, saltB64: string): string {
  return scryptSync(password, Buffer.from(saltB64, "base64"), SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  }).toString("base64");
}

// ---------------------------------------------------------------------------
// Minimal chainable admin client for page_share_links lookups:
//   .from("page_share_links").select(...).eq("token", t).maybeSingle()
// `row` is what maybeSingle() resolves to.
// ---------------------------------------------------------------------------
function makeAdmin(row: unknown) {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq"]) {
    chain[m] = () => chain;
  }
  chain.maybeSingle = async () => ({ data: row });
  return { from: () => chain };
}

beforeEach(() => {
  h.createAdminClient.mockReset();
  h.getCurrentUser.mockReset();
  h.cookies.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("verifySharedLinkPassword", () => {
  it("returns false when token is empty", async () => {
    const res = await verifySharedLinkPassword("", "hunter2");
    expect(res).toBe(false);
    // Short-circuits before touching the DB.
    expect(h.createAdminClient).not.toHaveBeenCalled();
  });

  it("returns false when password is empty", async () => {
    const res = await verifySharedLinkPassword("tok-1", "");
    expect(res).toBe(false);
    expect(h.createAdminClient).not.toHaveBeenCalled();
  });

  it("returns false when the row has no password_hash/salt", async () => {
    h.createAdminClient.mockResolvedValue(
      makeAdmin({ password_hash: null, password_salt: null }),
    );
    const res = await verifySharedLinkPassword("tok-1", "hunter2");
    expect(res).toBe(false);
  });

  it("returns false when no row is found", async () => {
    h.createAdminClient.mockResolvedValue(makeAdmin(null));
    const res = await verifySharedLinkPassword("tok-1", "hunter2");
    expect(res).toBe(false);
  });

  it("returns false when the stored hash does not match the password", async () => {
    const salt = Buffer.from("0123456789abcdef").toString("base64");
    h.createAdminClient.mockResolvedValue(
      makeAdmin({
        password_hash: expectedHash("correct-horse", salt),
        password_salt: salt,
      }),
    );
    const res = await verifySharedLinkPassword("tok-1", "wrong-password");
    expect(res).toBe(false);
  });

  it("returns true when the stored hash matches the password", async () => {
    const salt = Buffer.from("0123456789abcdef").toString("base64");
    const password = "hunter2";
    h.createAdminClient.mockResolvedValue(
      makeAdmin({
        password_hash: expectedHash(password, salt),
        password_salt: salt,
      }),
    );
    const res = await verifySharedLinkPassword("tok-1", password);
    expect(res).toBe(true);
  });
});

describe("unlockSharedLink", () => {
  it("returns Missing password when password is empty", async () => {
    const res = await unlockSharedLink("tok-1", "");
    expect(res).toEqual({ ok: false, error: "Missing password" });
    expect(h.createAdminClient).not.toHaveBeenCalled();
  });

  it("returns Missing password when token is empty", async () => {
    const res = await unlockSharedLink("", "hunter2");
    expect(res).toEqual({ ok: false, error: "Missing password" });
    expect(h.createAdminClient).not.toHaveBeenCalled();
  });

  it("returns Wrong password when verification fails", async () => {
    // Row exists but hash won't match → verify returns false.
    const salt = Buffer.from("0123456789abcdef").toString("base64");
    h.createAdminClient.mockResolvedValue(
      makeAdmin({
        password_hash: expectedHash("the-real-one", salt),
        password_salt: salt,
      }),
    );
    const setSpy = vi.fn();
    h.cookies.mockResolvedValue({ set: setSpy });

    const res = await unlockSharedLink("tok-1", "wrong-password");

    expect(res).toEqual({ ok: false, error: "Wrong password" });
    // No unlock cookie on the failure path.
    expect(setSpy).not.toHaveBeenCalled();
  });

  it("returns ok:true and sets a share_unlock_<token> cookie when verification passes", async () => {
    const salt = Buffer.from("0123456789abcdef").toString("base64");
    const password = "hunter2";
    h.createAdminClient.mockResolvedValue(
      makeAdmin({
        password_hash: expectedHash(password, salt),
        password_salt: salt,
      }),
    );
    const setSpy = vi.fn();
    h.cookies.mockResolvedValue({ set: setSpy });

    const res = await unlockSharedLink("tok-1", password);

    expect(res).toEqual({ ok: true });
    expect(setSpy).toHaveBeenCalledTimes(1);
    const [name, value, opts] = setSpy.mock.calls[0];
    expect(name).toBe("share_unlock_tok-1");
    expect(name.startsWith("share_unlock_")).toBe(true);
    expect(value).toBe("1");
    expect(opts).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/share/tok-1",
    });
  });
});
