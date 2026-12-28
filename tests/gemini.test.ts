import { beforeEach, describe, expect, it, vi } from "vitest";

const generateContent = vi.fn();
vi.mock("@google/genai", () => ({
  ThinkingLevel: { LOW: "LOW" },
  GoogleGenAI: class {
    models = { generateContent };
  },
}));
const fail = (status: number, message: string) => Object.assign(new Error(message), { status });
const load = async () => {
  vi.resetModules();
  vi.stubEnv("GEMINI_API_KEY", "test");
  return import("@/lib/adapt/gemini");
};
const opts = { system: "s", user: "u" };
const models = () => generateContent.mock.calls.map(([c]) => c.model);

describe("choosing a Gemini model", () => {
  beforeEach(() => {
    generateContent.mockReset();
    vi.stubEnv("GEMINI_MODEL", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it.each([
    ["closed to this key", 404, "model not found"],
    ["over its limit", 429, "quota exceeded"],
    ["overloaded", 503, "The model is overloaded"],
    ["refusing the request", 400, "invalid argument"],
  ])("moves to the next model when one is %s", async (_why, status, message) => {
    generateContent.mockRejectedValueOnce(fail(status, message)).mockResolvedValueOnce({ text: '{"ok":true}' });
    const { generateJson } = await load();
    expect((await generateJson(opts)).data).toEqual({ ok: true });
    expect(new Set(models()).size).toBe(2);
  });

  it("stops at once when the key itself is wrong", async () => {
    generateContent.mockRejectedValue(fail(400, "API key not valid. Please pass a valid API key."));
    const { generateJson } = await load();
    await expect(generateJson(opts)).rejects.toThrow(/API key/);
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it("starts no call it has no time for", async () => {
    const { generateJson } = await load();
    await expect(generateJson({ ...opts, deadline: Date.now() + 1000 })).rejects.toThrow(/time/);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("gives an older model a thinking budget and a newer one a level", async () => {
    generateContent.mockResolvedValue({ text: "{}" });
    vi.stubEnv("GEMINI_MODEL", "gemini-2.5-flash");
    await (await load()).generateJson(opts);
    vi.stubEnv("GEMINI_MODEL", "gemini-3.6-flash");
    await (await load()).generateJson(opts);
    expect(generateContent.mock.calls.map(([c]) => Object.keys(c.config.thinkingConfig)[0])).toEqual(["thinkingBudget", "thinkingLevel"]);
  });
});
