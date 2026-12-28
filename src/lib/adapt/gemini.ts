import "server-only";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { GEMINI_RESPONSE_SCHEMA } from "./schema";

/**
 * Tried in order. The next one is used when a model is retired, closed to this key, busy, over its
 * limit (each model has its own), or too slow. 2.5 works with the team's key, but Google has
 * closed it to accounts that never used it, so newer models stand behind it.
 */
const MODELS = [...new Set([process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash", "gemini-3.6-flash", "gemini-flash-latest", "gemini-3.5-flash-lite"])];
/** One call may take this long before the next model gets a turn. */
const CALL_MS = 35_000;
/** Not worth starting a call with less time than this. */
const MIN_CALL_MS = 6_000;

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly kind: "quota" | "rate" | "not_found" | "transient" | "other",
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

function classify(error: unknown): GeminiError {
  if (error instanceof GeminiError) return error;
  const status = typeof error === "object" && error && "status" in error ? Number((error as { status: unknown }).status) : undefined;
  const text = error instanceof Error ? error.message : String(error);
  if (status === 429 || /429|rate.?limit|too many requests/i.test(text)) {
    return new GeminiError(text, /quota|exhausted|billing|limit: 0/i.test(text) ? "quota" : "rate");
  }
  if (status === 403 || /quota|billing|permission/i.test(text)) return new GeminiError(text, "quota");
  if (status === 404 || /not found|is not supported|unknown model/i.test(text)) return new GeminiError(text, "not_found");
  if ((status && status >= 500) || /unavailable|overloaded|deadline|time(?:d )?out|abort|econnreset|fetch failed/i.test(text)) {
    return new GeminiError(text, "transient");
  }
  return new GeminiError(text, "other");
}

export function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

let client: GoogleGenAI | null = null;
function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new GeminiError("GEMINI_API_KEY is not configured", "other");
  client ??= new GoogleGenAI({ apiKey });
  return client;
}

export interface JsonCallOptions {
  system: string;
  user: string;
  maxOutputTokens?: number;
  /** When the whole request must be done (epoch ms). */
  deadline?: number;
  schema?: unknown;
}

async function callOnce(model: string, opts: JsonCallOptions, timeoutMs: number): Promise<unknown> {
  const response = await getClient().models.generateContent({
    model,
    contents: [{ role: "user", parts: [{ text: opts.user }] }],
    config: {
      systemInstruction: opts.system,
      maxOutputTokens: opts.maxOutputTokens ?? 16384,
      responseMimeType: "application/json",
      responseJsonSchema: opts.schema ?? GEMINI_RESPONSE_SCHEMA,
      // Gemini 3 and later take a level; 2.5 takes a token budget. Sending the wrong one is an error.
      thinkingConfig: /gemini-2\./.test(model) ? { thinkingBudget: 1024 } : { thinkingLevel: ThinkingLevel.LOW },
      abortSignal: AbortSignal.timeout(timeoutMs),
    },
  });
  const text = response.text?.trim();
  if (!text) throw new GeminiError("Empty response from model", "transient");
  try {
    return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new GeminiError("Model returned malformed JSON", "transient");
  }
}

/** Call Gemini for structured JSON, moving down the model list until one answers or time runs out. */
export async function generateJson(opts: JsonCallOptions): Promise<{ data: unknown; model: string }> {
  const deadline = opts.deadline ?? Date.now() + 50_000;
  let lastError: GeminiError | null = null;
  for (const model of MODELS) {
    const left = deadline - Date.now();
    if (left < MIN_CALL_MS) break;
    try {
      return { data: await callOnce(model, opts, Math.min(CALL_MS, left)), model };
    } catch (e) {
      lastError = classify(e);
      console.warn(`[gemini] ${model}: ${lastError.kind}`);
      // A bad key fails the same way on every model.
      if (/api.?key/i.test(lastError.message)) break;
    }
  }
  throw lastError ?? new GeminiError("Ran out of time", "transient");
}
