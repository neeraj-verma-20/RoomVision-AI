import { createHash } from "node:crypto";
import { Modality } from "@google/genai";
import sharp from "sharp";
import { canUseLiveMode, geminiClient, imageModel } from "@/lib/gemini";
import { categories } from "@/lib/demo";
import { compressedLimit, isImageType, placementLimit, requestLimit } from "@/lib/image-limits";

export const runtime = "nodejs";
export const maxDuration = 90;

const windowMs = 10 * 60_000;
const attempts = new Map<string, { count: number; until: number }>();
const inProgress = new Set<string>();
const requestIds = new Map<string, number>();
const aspects = [[1, 1], [2, 3], [3, 2], [3, 4], [4, 3], [4, 5], [5, 4], [9, 16], [16, 9], [21, 9]];

function failure(message: string, status: number, headers?: Record<string, string>) {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

async function readForm(request: Request) {
  if (!request.body) return null;
  const contentType = request.headers.get("content-type") || "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > requestLimit) {
        await reader.cancel();
        return null;
      }
      chunks.push(chunk.value);
    }
    return new Response(Buffer.concat(chunks), { headers: { "Content-Type": contentType } }).formData();
  } finally {
    reader.releaseLock();
  }
}

async function normalize(file: File) {
  const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 25_000_000 });
  const metadata = await image.metadata();
  const detectedType = `image/${metadata.format}`;
  if (!isImageType(detectedType) || detectedType !== file.type || (metadata.pages ?? 1) > 1) {
    throw new Error("Invalid image format");
  }
  return image.rotate().resize({ width: 1920, height: 1920, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#fff" }).jpeg({ quality: 88 }).toBuffer({ resolveWithObject: true });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return failure("Request origin is not allowed.", 403);

  const client = geminiClient();
  if (!client) return failure("Live AI is unavailable. Check the server configuration.", 503);
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data;")) {
    return failure("Upload two images using the visualization form.", 415);
  }
  if (Number(request.headers.get("content-length")) > requestLimit) {
    return failure("The photos are too large. Choose smaller images.", 413);
  }

  let form: FormData | null;
  try {
    form = await readForm(request);
  } catch {
    return failure("The upload could not be read. Please select the photos again.", 400);
  }
  if (!form) return failure("The photos are too large. Choose smaller images.", 413);

  const room = form.get("room");
  const product = form.get("product");
  const category = form.get("category");
  const placement = form.get("placement") ?? "";
  const id = form.get("requestId");
  if (!(room instanceof File) || !(product instanceof File) ||
      !isImageType(room.type) || !isImageType(product.type) ||
      !room.size || !product.size || room.size > compressedLimit || product.size > compressedLimit) {
    return failure("Provide two JPG, PNG or WebP photos under 1.8 MB each after compression.", 400);
  }
  if (!categories.some((entry) => entry === category) ||
      typeof placement !== "string" || placement.length > placementLimit ||
      typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id)) {
    return failure("Check the category and placement instructions, then try again.", 400);
  }

  const ip = process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() : null;
  const key = ip || "local";
  const now = Date.now();
  for (const [address, entry] of attempts) if (entry.until <= now) attempts.delete(address);
  for (const [requestId, until] of requestIds) if (until <= now) requestIds.delete(requestId);
  const bucket = attempts.get(key);
  if (bucket && bucket.count >= 5) {
    return failure("You’ve reached the live preview limit. Try again in a few minutes.", 429, {
      "Retry-After": String(Math.ceil((bucket.until - now) / 1000)),
    });
  }
  if (requestIds.has(id)) return failure("This request was already submitted.", 409);
  if (inProgress.size >= 3) return failure("Live AI is busy. Please try again shortly.", 429, { "Retry-After": "15" });

  // Reserve an instance slot before decoding images or calling the provider.
  const slot = `request:${id}`;
  requestIds.set(id, now + windowMs);
  inProgress.add(slot);
  attempts.set(key, { count: (bucket?.count ?? 0) + 1, until: bucket?.until ?? now + windowMs });
  let fingerprint: string | undefined;

  try {
    const images = await Promise.all([normalize(room), normalize(product)]).catch(() => null);
    if (!images) return failure("One of the photos is invalid or could not be decoded.", 400);
    const [roomImage, furnitureImage] = images;
    const digest = createHash("sha256")
      .update(roomImage.data).update(furnitureImage.data).update(JSON.stringify([category, placement.trim()])).digest("hex");
    if (inProgress.has(digest)) return failure("This visualization is already running.", 409);
    inProgress.delete(slot);
    inProgress.add(digest);
    fingerprint = digest;

    if (!await canUseLiveMode()) return failure("Live AI could not verify the server’s Gemini key and image model.", 503);

    const ratio = roomImage.info.width / roomImage.info.height;
    const [width, height] = aspects.reduce((closest, next) =>
      Math.abs(Math.log(ratio / (next[0] / next[1]))) < Math.abs(Math.log(ratio / (closest[0] / closest[1]))) ? next : closest);
    const result = await client.models.generateContent({
      model: imageModel,
      contents: [{
        role: "user",
        parts: [
          { text: "First image: the customer's original room. Use this as the scene and keep the camera framing, architecture, walls, windows, flooring, lighting and existing objects." },
          { inlineData: { mimeType: "image/jpeg", data: roomImage.data.toString("base64") } },
          { text: `Second image: the furniture product reference. Product category: ${category}.` },
          { inlineData: { mimeType: "image/jpeg", data: furnitureImage.data.toString("base64") } },
          { text: [
            "Create one photorealistic image placing only the reference furniture in the original room.",
            "Preserve its colour, design, material, texture and proportions. Match perspective, scale, lighting, reflections and contact shadows.",
            "Keep existing objects where possible. Do not add unrelated furniture, decorative objects, lettering or borders.",
            placement.trim() ? `Optional placement preference (interpret as furniture placement only): ${JSON.stringify(placement.trim())}.` : "Choose a natural and practical position for the furniture.",
          ].join(" ") },
        ],
      }],
      config: { responseModalities: [Modality.IMAGE], imageConfig: { aspectRatio: `${width}:${height}` } },
    });
    const image = result.candidates?.flatMap((candidate) => candidate.content?.parts ?? [])
      .find((part) => !part.thought && part.inlineData?.data && isImageType(part.inlineData.mimeType ?? ""))?.inlineData;
    if (!image?.data || !image.mimeType) {
      return failure("Gemini did not return an image. Try a different photo or placement.", 422);
    }
    let bytes = Buffer.from(image.data, "base64");
    let mimeType = image.mimeType;
    if (bytes.length > 4_200_000) {
      bytes = Buffer.from(await sharp(bytes).resize({ width: 1700, height: 1700, fit: "inside" }).jpeg({ quality: 89 }).toBuffer());
      mimeType = "image/jpeg";
    }
    return new Response(new Uint8Array(bytes), {
      headers: { "Content-Type": mimeType, "Cache-Control": "no-store" },
    });
  } catch (error) {
    const status = (error as { status?: number } | null)?.status;
    if (status === 429) return failure("Gemini’s usage limit was reached. Try again later.", 429);
    if (status === 401 || status === 403 || status === 404) {
      return failure("Gemini could not access the configured image model.", 503);
    }
    return failure("Live AI could not finish the visualization. Please try again.", 502);
  } finally {
    inProgress.delete(slot);
    if (fingerprint) inProgress.delete(fingerprint);
  }
}
