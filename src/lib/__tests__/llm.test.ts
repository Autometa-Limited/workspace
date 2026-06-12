import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { generateNarrative, classifyError } from "../llm";

const ORIGINAL_KEY = process.env.GEMINI_API_KEY;

beforeEach(() => {
  process.env.GEMINI_API_KEY = "test-key";
  vi.restoreAllMocks();
});

afterEach(() => {
  if (ORIGINAL_KEY === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = ORIGINAL_KEY;
});

function mockFetch(...responses: Array<Response | (() => Response)>) {
  const fn = vi.fn();
  for (const r of responses) {
    fn.mockResolvedValueOnce(typeof r === "function" ? r() : r);
  }
  vi.stubGlobal("fetch", fn);
  return fn;
}

function geminiOk(text: string): Response {
  return new Response(
    JSON.stringify({
      candidates: [
        { content: { parts: [{ text }] }, finishReason: "STOP" },
      ],
    }),
    { status: 200 },
  );
}

describe("generateNarrative", () => {
  it("posts to the Gemini endpoint and returns the model's text", async () => {
    const fn = mockFetch(geminiOk("Hello world."));

    const out = await generateNarrative({
      systemInstruction: "You are friendly.",
      userInput: "Say hi.",
    });

    expect(out).toBe("Hello world.");
    expect(fn).toHaveBeenCalledTimes(1);
    const url = fn.mock.calls[0][0] as string;
    expect(url).toContain("generateContent");
    expect(url).toContain("key=test-key");
    const body = JSON.parse(fn.mock.calls[0][1].body) as {
      systemInstruction: { parts: Array<{ text: string }> };
      contents: Array<{ role: string }>;
      generationConfig: { temperature: number; maxOutputTokens: number };
    };
    expect(body.systemInstruction.parts[0].text).toBe("You are friendly.");
    expect(body.contents[0].role).toBe("user");
    expect(body.generationConfig.temperature).toBe(0.7);
    expect(body.generationConfig.maxOutputTokens).toBe(4096);
  });

  it("forwards an explicit model + tuning params into the request body / URL", async () => {
    const fn = mockFetch(geminiOk("ok"));
    await generateNarrative({
      systemInstruction: "x",
      userInput: "y",
      temperature: 0.1,
      maxOutputTokens: 256,
      model: "gemini-2.5-pro",
    });
    const url = fn.mock.calls[0][0] as string;
    expect(url).toContain("gemini-2.5-pro");
    const body = JSON.parse(fn.mock.calls[0][1].body) as {
      generationConfig: { temperature: number; maxOutputTokens: number };
    };
    expect(body.generationConfig.temperature).toBe(0.1);
    expect(body.generationConfig.maxOutputTokens).toBe(256);
  });

  it("throws when GEMINI_API_KEY is unset", async () => {
    delete process.env.GEMINI_API_KEY;
    await expect(
      generateNarrative({ systemInstruction: "", userInput: "" }),
    ).rejects.toThrow("GEMINI_API_KEY not set");
  });

  it("throws on 4xx (retry attempt also throws since the request is the same)", async () => {
    // The retry loop re-runs on any thrown error in the try block, so a
    // 4xx surfaces from the second attempt — but the message comes from
    // a 4xx all the same. The behaviour that matters: caller sees the
    // 4xx error.
    mockFetch(
      new Response("bad request", { status: 400 }),
      new Response("bad request", { status: 400 }),
    );
    await expect(
      generateNarrative({ systemInstruction: "", userInput: "" }),
    ).rejects.toThrow(/Gemini API 400/);
  });

  it("retries once on 5xx and succeeds on the second attempt", async () => {
    const fn = mockFetch(
      new Response("server overloaded", { status: 503 }),
      geminiOk("recovered"),
    );
    const out = await generateNarrative({
      systemInstruction: "",
      userInput: "",
    });
    expect(out).toBe("recovered");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("gives up after the second 5xx", async () => {
    mockFetch(
      new Response("first failure", { status: 503 }),
      new Response("second failure", { status: 503 }),
    );
    await expect(
      generateNarrative({ systemInstruction: "", userInput: "" }),
    ).rejects.toThrow(/Gemini API 503/);
  });

  // Each of the JSON-level error shapes throws inside the try{} block,
  // and the retry loop re-runs the request a second time. Queue the
  // same error response twice so both attempts produce it before the
  // final throw bubbles up.

  it("surfaces a JSON-level error from the API as a thrown error", async () => {
    const errResponse = () =>
      new Response(
        JSON.stringify({
          error: {
            code: 401,
            message: "API key invalid",
            status: "UNAUTHENTICATED",
          },
        }),
        { status: 200 },
      );
    mockFetch(errResponse(), errResponse());
    await expect(
      generateNarrative({ systemInstruction: "", userInput: "" }),
    ).rejects.toThrow(/API key invalid.*UNAUTHENTICATED/);
  });

  it("throws when Gemini blocks the prompt", async () => {
    const blocked = () =>
      new Response(
        JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }),
        { status: 200 },
      );
    mockFetch(blocked(), blocked());
    await expect(
      generateNarrative({ systemInstruction: "", userInput: "" }),
    ).rejects.toThrow(/blocked the prompt: SAFETY/);
  });

  it("throws when the response has no text candidate", async () => {
    const noText = () =>
      new Response(
        JSON.stringify({ candidates: [{ finishReason: "MAX_TOKENS" }] }),
        { status: 200 },
      );
    mockFetch(noText(), noText());
    await expect(
      generateNarrative({ systemInstruction: "", userInput: "" }),
    ).rejects.toThrow(/no text \(finish=MAX_TOKENS\)/);
  });

  it("falls back to 'no candidate' when finishReason is missing too", async () => {
    const empty = () =>
      new Response(JSON.stringify({ candidates: [] }), { status: 200 });
    mockFetch(empty(), empty());
    await expect(
      generateNarrative({ systemInstruction: "", userInput: "" }),
    ).rejects.toThrow(/finish=no candidate/);
  });
});

describe("classifyError", () => {
  it("calls the LLM with a low temperature and short maxOutputTokens", async () => {
    const fn = mockFetch(geminiOk("Looks like a null deref."));
    const out = await classifyError({
      errorMessage: "Cannot read property 'x' of null",
      stack: "at foo (file.js:1)",
      context: { route: "/api/x" },
    });
    expect(out).toBe("Looks like a null deref.");
    const body = JSON.parse(fn.mock.calls[0][1].body) as {
      generationConfig: { temperature: number; maxOutputTokens: number };
      contents: Array<{ parts: Array<{ text: string }> }>;
    };
    expect(body.generationConfig.temperature).toBe(0.2);
    expect(body.generationConfig.maxOutputTokens).toBe(200);
    const userText = body.contents[0].parts[0].text;
    expect(userText).toContain("Cannot read property 'x' of null");
    expect(userText).toContain("at foo");
    expect(userText).toContain('"route":"/api/x"');
  });

  it("works without optional stack / context fields", async () => {
    const fn = mockFetch(geminiOk("ok"));
    await classifyError({ errorMessage: "boom" });
    const body = JSON.parse(fn.mock.calls[0][1].body) as {
      contents: Array<{ parts: Array<{ text: string }> }>;
    };
    expect(body.contents[0].parts[0].text).toContain("boom");
    expect(body.contents[0].parts[0].text).not.toContain("Stack:");
  });
});
