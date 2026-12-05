import type { Env } from "../env";

export interface ImageRequest {
  prompt: string;
  width: number;
  height: number;
  /** Up to 4 images, each already <= 512x512. */
  referenceImages?: Uint8Array[];
}

export interface GeneratedImage {
  bytes: Uint8Array;
  contentType: string;
}

export interface ImageProvider {
  readonly name: string;
  generate(req: ImageRequest): Promise<GeneratedImage>;
}

export const ASPECTS = {
  square: { width: 1024, height: 1024 },
  portrait: { width: 832, height: 1216 },
  landscape: { width: 1216, height: 832 },
} as const;

export type Aspect = keyof typeof ASPECTS;

export function sniffContentType(bytes: Uint8Array): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57) return "image/webp";
  return "application/octet-stream";
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64.replace(/^data:[^,]+,/, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const WORKERS_AI_MODEL = "@cf/black-forest-labs/flux-2-klein-9b";

/**
 * FLUX.2 [klein] 9B on Workers AI (https://developers.cloudflare.com/workers-ai/models/flux-2-klein-9b/).
 * FLUX.2 models take multipart form data, even for prompt-only requests.
 */
export class WorkersAiProvider implements ImageProvider {
  readonly name = `workers-ai:${WORKERS_AI_MODEL}`;
  constructor(private readonly ai: Ai) {}

  async generate({ prompt, width, height, referenceImages = [] }: ImageRequest): Promise<GeneratedImage> {
    const form = new FormData();
    form.append("prompt", prompt);
    form.append("width", String(width));
    form.append("height", String(height));
    referenceImages.slice(0, 4).forEach((img, i) => {
      form.append(`input_image_${i}`, new Blob([img], { type: sniffContentType(img) }));
    });
    // Serialising through a Response produces the body stream and the boundary-bearing content type.
    const encoded = new Response(form);
    const result = (await this.ai.run(WORKERS_AI_MODEL as keyof AiModels, {
      multipart: { body: encoded.body, contentType: encoded.headers.get("content-type")! },
    } as never)) as { image?: string };
    if (!result?.image) throw new Error("Workers AI returned no image.");
    const bytes = fromBase64(result.image);
    return { bytes, contentType: sniffContentType(bytes) };
  }
}

/** fal.ai FLUX.2 [pro] (https://fal.ai/models/fal-ai/flux-2-pro); the /edit endpoint takes reference images as data URIs. */
export class FalProvider implements ImageProvider {
  readonly name = "fal:fal-ai/flux-2-pro";
  constructor(private readonly key: string) {}

  async generate({ prompt, width, height, referenceImages = [] }: ImageRequest): Promise<GeneratedImage> {
    const refs = referenceImages.slice(0, 4);
    const endpoint = refs.length ? "https://fal.run/fal-ai/flux-2-pro/edit" : "https://fal.run/fal-ai/flux-2-pro";
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Key ${this.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt,
        image_size: { width, height },
        output_format: "jpeg",
        sync_mode: true,
        ...(refs.length && { image_urls: refs.map((b) => `data:${sniffContentType(b)};base64,${toBase64(b)}`) }),
      }),
    });
    if (!res.ok) throw new Error(`fal.ai HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as { images?: { url: string; content_type?: string }[] };
    const url = data.images?.[0]?.url;
    if (!url) throw new Error("fal.ai returned no image.");
    const bytes = url.startsWith("data:") ? fromBase64(url) : new Uint8Array(await (await fetch(url)).arrayBuffer());
    return { bytes, contentType: sniffContentType(bytes) };
  }
}

export function imageProvider(env: Env): ImageProvider {
  if (env.IMAGE_PROVIDER === "fal" && env.FAL_KEY) return new FalProvider(env.FAL_KEY);
  return new WorkersAiProvider(env.AI);
}
