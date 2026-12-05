import type { Env } from "../env";
import { toBase64, type GeneratedImage } from "./provider";

const PREFIX = "images/";
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export const LIMIT_PER_BRAND_PER_DAY = 40;
export const LIMIT_TOTAL_PER_DAY = 150;

export function publicImageUrl(env: Env, key: string): string {
  return `${env.PUBLIC_BASE_URL.replace(/\/+$/, "")}/img/${key.slice(PREFIX.length)}`;
}

export interface ImageMeta {
  kind: string;
  subject: string;
  prompt: string;
  aspect: string;
  provider: string;
}

export async function saveImage(env: Env, brandId: string, img: GeneratedImage, meta: ImageMeta) {
  const key = `${PREFIX}${brandId}/${crypto.randomUUID()}.${EXT[img.contentType] ?? "bin"}`;
  const createdAt = new Date().toISOString();
  await env.IMAGES.put(key, img.bytes, {
    httpMetadata: { contentType: img.contentType },
    // R2 caps custom metadata size, so long prompts are truncated here (the full prompt is returned to the caller).
    customMetadata: {
      kind: meta.kind,
      aspect: meta.aspect,
      provider: meta.provider,
      subject: meta.subject.slice(0, 200),
      prompt: meta.prompt.slice(0, 1500),
      createdAt,
    },
  });
  return { key, url: publicImageUrl(env, key), createdAt };
}

export async function listImages(env: Env, brandId: string) {
  const listed = await env.IMAGES.list({ prefix: `${PREFIX}${brandId}/`, limit: 500, include: ["customMetadata"] });
  return listed.objects
    .map((o) => ({
      url: publicImageUrl(env, o.key),
      kind: o.customMetadata?.kind ?? "unknown",
      aspect: o.customMetadata?.aspect,
      subject: o.customMetadata?.subject,
      createdAt: o.customMetadata?.createdAt ?? o.uploaded.toISOString(),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** GET /img/<rest> serves R2 key images/<rest>. */
export async function serveImage(env: Env, rest: string): Promise<Response> {
  if (!rest || rest.includes("..")) return new Response("Not found", { status: 404 });
  const obj = await env.IMAGES.get(`${PREFIX}${rest}`);
  if (!obj) return new Response("Not found", { status: 404 });
  return new Response(obj.body, {
    headers: {
      "Content-Type": obj.httpMetadata?.contentType ?? "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
      ETag: obj.httpEtag,
    },
  });
}

// ---------- daily cost guard ----------

const quotaKeys = (brandId: string) => {
  const day = new Date().toISOString().slice(0, 10);
  return { day, total: `quota:img:${day}`, brand: `quota:img:${day}:${brandId}` };
};

export async function checkQuota(env: Env, brandId: string) {
  const k = quotaKeys(brandId);
  const [total, brand] = await Promise.all([env.BRANDS.get(k.total), env.BRANDS.get(k.brand)]);
  const usage = { day: k.day, brand: Number(brand ?? 0), total: Number(total ?? 0) };
  if (usage.brand >= LIMIT_PER_BRAND_PER_DAY) {
    throw new Error(
      `Daily image limit reached for brand "${brandId}" (${LIMIT_PER_BRAND_PER_DAY} per UTC day). Reuse existing images (list_images) or try again after 00:00 UTC.`,
    );
  }
  if (usage.total >= LIMIT_TOTAL_PER_DAY) {
    throw new Error(
      `Daily image limit reached for this server (${LIMIT_TOTAL_PER_DAY} per UTC day across all brands). Reuse existing images (list_images) or try again after 00:00 UTC.`,
    );
  }
  return usage;
}

/** Counts a successful generation. Read-then-write; small overshoots under concurrency are acceptable. */
export async function recordGeneration(env: Env, brandId: string, usage: { brand: number; total: number }) {
  const k = quotaKeys(brandId);
  const ttl = { expirationTtl: 60 * 60 * 48 };
  await Promise.all([
    env.BRANDS.put(k.total, String(usage.total + 1), ttl),
    env.BRANDS.put(k.brand, String(usage.brand + 1), ttl),
  ]);
  return { brand: usage.brand + 1, total: usage.total + 1 };
}

// ---------- preview for the agent ----------

const PREVIEW_MAX_BYTES = 150_000;

/**
 * A small JPEG (512px wide) of a generated image, base64, for an MCP image content block so the agent can
 * look at what it made. Returns null if it can't be made small enough or the transform fails: the preview
 * is a convenience and must never fail the generation.
 */
export async function previewJpeg(env: Env, bytes: Uint8Array): Promise<{ data: string; bytes: number } | null> {
  try {
    for (const quality of [72, 55, 40]) {
      const out = await env.IMAGE_TRANSFORMS.input(new Response(bytes).body!)
        .transform({ width: 512, fit: "scale-down" })
        .output({ format: "image/jpeg", quality });
      const jpeg = new Uint8Array(await new Response(out.image()).arrayBuffer());
      if (jpeg.length <= PREVIEW_MAX_BYTES) return { data: toBase64(jpeg), bytes: jpeg.length };
    }
  } catch (err) {
    console.error(JSON.stringify({ message: "preview failed", error: String(err) }));
  }
  return null;
}

// ---------- reference images ----------

/**
 * Loads a reference image from our own /img/ URLs (read straight from R2) or the Shopify CDN,
 * then shrinks it to fit 512x512, the most FLUX.2 on Workers AI accepts.
 */
export async function loadReference(env: Env, url: string, ownHosts: string[]): Promise<Uint8Array> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error(`Reference image "${url}" is not a valid URL.`);
  }

  let source: ReadableStream<Uint8Array> | null = null;
  if (ownHosts.includes(u.host) && u.pathname.startsWith("/img/")) {
    const obj = await env.IMAGES.get(`${PREFIX}${decodeURIComponent(u.pathname.slice(5))}`);
    if (!obj) throw new Error(`Reference image ${url} doesn't exist.`);
    source = obj.body;
  } else if (u.hostname === "cdn.shopify.com") {
    u.searchParams.set("width", "1024");
    const res = await fetch(u.toString());
    if (!res.ok || !res.body) throw new Error(`Couldn't fetch reference image ${url} (HTTP ${res.status}).`);
    source = res.body;
  } else {
    throw new Error(`Reference image ${url} must be one of this server's /img/ URLs or a cdn.shopify.com URL.`);
  }

  const out = await env.IMAGE_TRANSFORMS.input(source)
    .transform({ width: 512, height: 512, fit: "scale-down" })
    .output({ format: "image/jpeg", quality: 90 });
  return new Uint8Array(await new Response(out.image()).arrayBuffer());
}
