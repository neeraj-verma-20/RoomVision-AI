import { GoogleGenAI } from "@google/genai";

export const imageModel = process.env.GEMINI_IMAGE_MODEL?.trim() || "gemini-3.1-flash-image";

let cached: { enabled: boolean; until: number } | undefined;
let pending: Promise<boolean> | undefined;

export function geminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || !/^gemini-(?:nano-banana-[a-z0-9.\-]+|[a-z0-9.\-]+-image(?:-[a-z0-9.\-]+)?)$/.test(imageModel)) {
    return null;
  }
  return new GoogleGenAI({ apiKey, vertexai: false, httpOptions: { timeout: 75_000, retryOptions: { attempts: 1 } } });
}

export async function canUseLiveMode() {
  const client = geminiClient();
  if (!client) return false;
  if (cached && cached.until > Date.now()) return cached.enabled;

  pending ??= client.models.get({ model: imageModel, config: { httpOptions: { timeout: 6_000 } } })
    .then(() => true, () => false)
    .then((enabled) => {
      cached = { enabled, until: Date.now() + (enabled ? 120_000 : 15_000) };
      return enabled;
    })
    .finally(() => { pending = undefined; });
  return pending;
}
