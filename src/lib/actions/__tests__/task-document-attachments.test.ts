import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  createAdminClientMock,
  getEffectiveOrgIdMock,
  getCurrentUserMock,
  uploadWorkspaceFileMock,
} = vi.hoisted(() => ({
  createAdminClientMock: vi.fn(),
  getEffectiveOrgIdMock: vi.fn(),
  getCurrentUserMock: vi.fn(),
  uploadWorkspaceFileMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: createAdminClientMock,
  createClient: vi.fn(),
}));
vi.mock("../organizations", () => ({ getEffectiveOrgId: getEffectiveOrgIdMock }));
vi.mock("@/lib/data/common", () => ({ getCurrentUser: getCurrentUserMock }));
vi.mock("../workspace", () => ({ uploadWorkspaceFile: uploadWorkspaceFileMock }));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

import {
  setTaskDocument,
  setTaskGrooming,
  attachFileToTask,
  removeTaskAttachment,
} from "../tasks";

// Capturing Supabase mock: .single() resolves the configured row; awaiting the
// chain (used by update().eq().eq()) resolves {error:null}; update payloads are
// recorded for assertions.
function makeSupabase(rowData: unknown, captured: Record<string, unknown>[]) {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "update"]) {
    chain[m] = (...args: unknown[]) => {
      if (m === "update") captured.push(args[0] as Record<string, unknown>);
      return chain;
    };
  }
  chain.single = async () => ({ data: rowData, error: null });
  chain.then = (resolve: (v: unknown) => unknown) => resolve({ error: null });
  return { from: () => chain };
}

beforeEach(() => {
  createAdminClientMock.mockReset();
  getEffectiveOrgIdMock.mockReset().mockResolvedValue("org-1");
  getCurrentUserMock.mockReset().mockResolvedValue({ id: "u1" });
  uploadWorkspaceFileMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("setTaskDocument", () => {
  it("persists the markdown body", async () => {
    const captured: Record<string, unknown>[] = [];
    createAdminClientMock.mockResolvedValue(makeSupabase(null, captured));
    const res = await setTaskDocument("t1", "# Business Problem");
    expect(res.success).toBe(true);
    expect(captured[0]).toEqual({ document_md: "# Business Problem" });
  });

  it("stores null when cleared (empty string)", async () => {
    const captured: Record<string, unknown>[] = [];
    createAdminClientMock.mockResolvedValue(makeSupabase(null, captured));
    await setTaskDocument("t1", "   ");
    expect(captured[0]).toEqual({ document_md: null });
  });

  it("rejects when not authenticated", async () => {
    getCurrentUserMock.mockResolvedValue(null);
    const res = await setTaskDocument("t1", "x");
    expect(res.success).toBe(false);
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });
});

describe("setTaskGrooming", () => {
  it("stamps checked_at/checked_by and persists the snapshot", async () => {
    const captured: Record<string, unknown>[] = [];
    createAdminClientMock.mockResolvedValue(makeSupabase(null, captured));
    const res = await setTaskGrooming("t1", {
      verdict: "ready",
      decision: "Cloud agent can start automatically",
      summary: "All checklist items present.",
    });
    expect(res.success).toBe(true);
    const payload = captured[0]!.grooming as Record<string, unknown>;
    expect(payload.verdict).toBe("ready");
    expect(payload.checked_by).toBe("u1");
    expect(typeof payload.checked_at).toBe("string");
  });

  it("stores null when cleared", async () => {
    const captured: Record<string, unknown>[] = [];
    createAdminClientMock.mockResolvedValue(makeSupabase(null, captured));
    await setTaskGrooming("t1", null);
    expect(captured[0]).toEqual({ grooming: null });
  });

  it("rejects when not authenticated", async () => {
    getCurrentUserMock.mockResolvedValue(null);
    const res = await setTaskGrooming("t1", {
      verdict: "ready",
      decision: "",
      summary: "x",
    });
    expect(res.success).toBe(false);
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });
});

describe("attachFileToTask", () => {
  function fd(name: string, type: string) {
    const f = new File(["data"], name, { type });
    const form = new FormData();
    form.append("file", f);
    return form;
  }

  it("uploads then appends the attachment", async () => {
    uploadWorkspaceFileMock.mockResolvedValue({
      url: "https://x/brd.pdf#size=4",
      size: 4,
      mimeType: "application/pdf",
    });
    const captured: Record<string, unknown>[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase({ attachments: [] }, captured),
    );

    const res = await attachFileToTask("t1", fd("brd.pdf", "application/pdf"));
    expect(res.success).toBe(true);
    expect(captured[0]).toEqual({
      attachments: [
        {
          url: "https://x/brd.pdf#size=4",
          name: "brd.pdf",
          mime: "application/pdf",
          size: 4,
        },
      ],
    });
  });

  it("errors when the upload fails", async () => {
    uploadWorkspaceFileMock.mockResolvedValue(null);
    const captured: Record<string, unknown>[] = [];
    createAdminClientMock.mockResolvedValue(makeSupabase(null, captured));
    const res = await attachFileToTask("t1", fd("x.pdf", "application/pdf"));
    expect(res.success).toBe(false);
    expect(captured).toHaveLength(0);
  });
});

describe("removeTaskAttachment", () => {
  it("filters the attachment out by url", async () => {
    const captured: Record<string, unknown>[] = [];
    createAdminClientMock.mockResolvedValue(
      makeSupabase(
        { attachments: [{ url: "a" }, { url: "b" }] },
        captured,
      ),
    );
    const res = await removeTaskAttachment("t1", "a");
    expect(res.success).toBe(true);
    expect(captured[0]).toEqual({ attachments: [{ url: "b" }] });
  });
});
