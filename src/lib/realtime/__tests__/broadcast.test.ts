// The module under test starts with `import "server-only"`, which throws when
// loaded outside a real Next.js server bundle. Stub it to a no-op module BEFORE
// importing. `vi.mock` is hoisted above the imports, so this runs first.
vi.mock("server-only", () => ({}));

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { broadcastPageUpdate, pageUpdatesTopic } from "../broadcast";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("pageUpdatesTopic", () => {
  it("builds the page-updates topic for a page id", () => {
    expect(pageUpdatesTopic("abc")).toBe("page-updates:abc");
  });
});

describe("broadcastPageUpdate", () => {
  it("POSTs a broadcast message to the Realtime endpoint when env is set", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc-key");

    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;

    await broadcastPageUpdate("p1");

    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://test.supabase.co/realtime/v1/api/broadcast");
    expect(init.method).toBe("POST");

    const headers = init.headers as Record<string, string>;
    expect(headers.apikey).toBe("svc-key");

    const body = JSON.parse(init.body as string);
    expect(body.messages[0].topic).toBe("page-updates:p1");
    expect(body.messages[0].event).toBe("updated");
    expect(body.messages[0].payload.pageId).toBe("p1");
  });

  it("no-ops (does not fetch) when the Supabase URL env is missing", async () => {
    // Only a key is present; URL is absent.
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc-key");

    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;

    await expect(broadcastPageUpdate("p1")).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("no-ops (does not fetch) when pageId is empty", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc-key");

    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;

    await expect(broadcastPageUpdate("")).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("swallows fetch failures and still resolves", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc-key");

    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock.mockRejectedValueOnce(new Error("network down"));

    // Quiet the expected console.warn from the swallowed error.
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(broadcastPageUpdate("p1")).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    warnSpy.mockRestore();
  });
});
