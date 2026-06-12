/**
 * Gemini wrapper for narrative + classification tasks.
 *
 * Centralised so multiple consumers (director digest, observability error
 * translation, future agent tasks) share one API client, one auth path,
 * one set of retries.
 *
 * Reads GEMINI_API_KEY from env. Optionally GEMINI_MODEL (defaults below).
 *
 * Two top-level helpers:
 *   - generateNarrative(opts) — long-form prose from a structured input
 *   - classifyError(opts)     — short structured tag from a stack trace
 *
 * Internally both go through callGemini().
 */

const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const ENDPOINT = (model: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

interface GeminiTextPart {
  text: string;
}
interface GeminiContent {
  role: "user" | "model";
  parts: GeminiTextPart[];
}
interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: GeminiTextPart[] };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
  error?: { code: number; message: string; status: string };
}

/**
 * Low-level call. Returns the model's text or throws.
 * Retries once on 5xx / network failure.
 */
async function callGemini(opts: {
  systemInstruction?: string;
  contents: GeminiContent[];
  temperature?: number;
  maxOutputTokens?: number;
  model?: string;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY not set");
  }

  const model = opts.model || DEFAULT_MODEL;
  const url = `${ENDPOINT(model)}?key=${apiKey}`;

  const body = {
    ...(opts.systemInstruction
      ? {
          systemInstruction: {
            parts: [{ text: opts.systemInstruction }],
          },
        }
      : {}),
    contents: opts.contents,
    generationConfig: {
      temperature: opts.temperature ?? 0.7,
      maxOutputTokens: opts.maxOutputTokens ?? 4096,
    },
  };

  let lastError: Error | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const errBody = await res.text();
        // 4xx is non-retryable (bad key, bad request). 5xx retries.
        if (res.status < 500 || attempt === 1) {
          throw new Error(
            `Gemini API ${res.status}: ${errBody.slice(0, 500)}`,
          );
        }
        lastError = new Error(`Gemini ${res.status} (retrying)`);
        continue;
      }

      const json = (await res.json()) as GeminiResponse;

      if (json.error) {
        throw new Error(
          `Gemini API error: ${json.error.message} (${json.error.status})`,
        );
      }

      if (json.promptFeedback?.blockReason) {
        throw new Error(
          `Gemini blocked the prompt: ${json.promptFeedback.blockReason}`,
        );
      }

      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        const finish = json.candidates?.[0]?.finishReason ?? "no candidate";
        throw new Error(`Gemini returned no text (finish=${finish})`);
      }

      return text;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt === 1) break;
    }
  }

  throw lastError ?? new Error("Gemini call failed (unknown)");
}

/**
 * Generate long-form prose narrative from structured input.
 *
 * Used by the director digest. The systemInstruction sets the voice;
 * `userInput` carries the data.
 */
export async function generateNarrative(opts: {
  systemInstruction: string;
  userInput: string;
  temperature?: number;
  maxOutputTokens?: number;
  model?: string;
}): Promise<string> {
  return callGemini({
    systemInstruction: opts.systemInstruction,
    contents: [{ role: "user", parts: [{ text: opts.userInput }] }],
    temperature: opts.temperature ?? 0.7,
    maxOutputTokens: opts.maxOutputTokens ?? 4096,
    model: opts.model,
  });
}

/**
 * Classify an error message + stack into a short, human-readable summary.
 * For observability error translation (Phase 8 of APM rollout).
 *
 * Returns plain text; cap output low to avoid runaway LLM costs during
 * an error storm.
 */
export async function classifyError(opts: {
  errorMessage: string;
  stack?: string;
  context?: Record<string, unknown>;
  model?: string;
}): Promise<string> {
  const userInput = [
    `Error: ${opts.errorMessage}`,
    opts.stack ? `\nStack:\n${opts.stack.slice(0, 2000)}` : "",
    opts.context
      ? `\nContext: ${JSON.stringify(opts.context).slice(0, 500)}`
      : "",
  ].join("\n");

  return callGemini({
    systemInstruction:
      "You are a senior engineer summarising production errors. Given a raw error message and stack, output ONE short paragraph (max 60 words) explaining: (1) what most likely went wrong in plain language, (2) where to look first to fix it. No code. No bullet points. No preamble.",
    contents: [{ role: "user", parts: [{ text: userInput }] }],
    temperature: 0.2,
    maxOutputTokens: 200,
    model: opts.model,
  });
}
