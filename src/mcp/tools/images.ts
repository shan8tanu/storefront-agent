import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { httpsUrl, slug } from "../../brand/schema";
import { getBrand, getEditableBrand } from "../../brand/store";
import type { Env } from "../../env";
import { buildPrompt, IMAGE_KINDS } from "../../images/prompts";
import { logoReferenceUrl } from "../../images/logo";
import { ASPECTS, imageProvider } from "../../images/provider";
import {
  checkQuota,
  LIMIT_PER_BRAND_PER_DAY,
  LIMIT_TOTAL_PER_DAY,
  listImages,
  loadReference,
  previewJpeg,
  recordGeneration,
  saveImage,
} from "../../images/store";
import { getProductMedia, setProductImages, setVariantImages } from "../../shopify/media";
import { json, type Urls } from "../urls";

async function requireBrand(env: Env, brandId: string) {
  const brand = await getBrand(env, brandId);
  if (!brand) throw new Error(`No brand "${brandId}". Call list_brands to see existing ids.`);
  return brand;
}

export function registerImageTools(server: McpServer, env: Env, urls: Urls, origin: string) {
  const ownHosts = [...new Set([new URL(env.PUBLIC_BASE_URL).host, new URL(origin).host])];

  server.registerTool(
    "generate_image",
    {
      title: "Generate brand image",
      description: [
        "Generates ONE on-brand image and stores it; returns a public image_url usable in create_product, set_product_images and PDP sections (feature_split, story, gallery_strip).",
        "The prompt is built for you: subject + a template for the kind + the brand's imagery rules (style, background, props, avoid) + safety rules (no close-up faces of real people, no third-party logos).",
        "Kinds: packshot (studio catalogue shot, use first for every product), lifestyle (in use in a realistic Indian setting for the brand's audience), detail (macro of material/texture), texture (abstract background, no product), flatlay (top-down with props).",
        "Write `subject` as a concrete physical description, e.g. 'a matte kraft-paper coffee pouch', 'a tan vegetable-tanned leather sling bag with a brass buckle', 'a rust hand-knitted wool crewneck sweater'.",
        "For product consistency, generate the packshot first, then pass its image_url in reference_image_urls for lifestyle/detail/flatlay shots.",
        "label_text: the brand name, only when the product has packaging. It is printed once, small, on the main label only. Omit it and the image has no text.",
        "use_logo_reference: for packshots of packaged products, set true to attach the brand's real logo (rendered from its SVG or wordmark) as a reference, so the label matches the logo. It takes one of the 4 reference slots.",
        "The result includes a 512px preview of the image as image content: look at it. For a packshot with a label, check the text is spelled right and matches the brand's wordmark; if not, regenerate once with a subject that describes the wordmark (font style, case, colour, logo mark).",
        `Each call takes roughly 5-20 s. Limits: ${LIMIT_PER_BRAND_PER_DAY} images per brand and ${LIMIT_TOTAL_PER_DAY} total per UTC day; reuse images (list_images) where you can.`,
      ].join(" "),
      inputSchema: z.object({
        brand_id: slug,
        subject: z.string().trim().min(3).max(300).describe("What to show, described physically"),
        kind: z.enum(IMAGE_KINDS),
        aspect: z
          .enum(["square", "portrait", "landscape"])
          .default("square")
          .describe("square 1024x1024 (product gallery), portrait 832x1216 (feature_split, gallery_strip), landscape 1216x832 (story)"),
        label_text: z
          .string()
          .trim()
          .max(40)
          .optional()
          .describe("Exact text on the main label only, once and small, e.g. the brand name. Omit for no text."),
        reference_image_urls: z
          .array(z.string().url())
          .max(4)
          .optional()
          .describe("Up to 4 images to stay consistent with: this server's /img/ URLs or cdn.shopify.com URLs (3 when use_logo_reference is on)"),
        use_logo_reference: z
          .boolean()
          .default(false)
          .describe("Packshots of packaged products: attach the brand's own logo as a reference so the label shows the real logo instead of an invented one."),
      }),
    },
    async ({ brand_id, subject, kind, aspect, label_text, reference_image_urls, use_logo_reference }) => {
      const brand = await getEditableBrand(env, brand_id);
      if (use_logo_reference && (reference_image_urls?.length ?? 0) > 3) {
        throw new Error("With use_logo_reference, pass at most 3 reference_image_urls (the logo takes the 4th slot).");
      }
      const usage = await checkQuota(env, brand_id);
      const refs = await Promise.all((reference_image_urls ?? []).map((u) => loadReference(env, u, ownHosts)));
      const logoUrl = use_logo_reference ? await logoReferenceUrl(env, brand) : undefined;
      const logoRef = logoUrl ? await loadReference(env, logoUrl, ownHosts) : undefined;
      const prompt = buildPrompt({
        brand,
        subject,
        kind,
        labelText: label_text,
        hasReferences: refs.length > 0,
        hasLogoReference: !!logoRef,
      });
      const provider = imageProvider(env);
      const { width, height } = ASPECTS[aspect];

      const started = Date.now();
      const img = await provider.generate({ prompt, width, height, referenceImages: logoRef ? [...refs, logoRef] : refs }).catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        if (/3030|flagged/i.test(message)) {
          throw new Error(
            "The image provider's safety filter flagged this request (often a false positive). Rephrase the subject more plainly and try again; this attempt didn't count towards the daily limit.",
          );
        }
        if (/4006|daily free allocation/i.test(message)) {
          throw new Error(
            "Workers AI's daily free allowance (10,000 neurons, about 7 images) is used up. Image generation resumes after 00:00 UTC, or immediately once the Cloudflare account is on Workers Paid. Reuse existing images (list_images) meanwhile.",
          );
        }
        if (/3043|unavailable/i.test(message)) {
          throw new Error("The image provider's moderation service was temporarily unavailable. Try the same call again.");
        }
        throw err;
      });
      const seconds = Math.round((Date.now() - started) / 100) / 10;

      const saved = await saveImage(env, brand_id, img, { kind, subject, prompt, aspect, provider: provider.name });
      const after = await recordGeneration(env, brand_id, usage);
      const preview = await previewJpeg(env, img.bytes);
      const result = json({
        image_url: saved.url,
        prompt_used: prompt,
        ...(logoUrl && { logo_reference_url: logoUrl }),
        kind,
        aspect,
        width,
        height,
        provider: provider.name,
        seconds,
        bytes: img.bytes.length,
        usage_today: { brand: `${after.brand}/${LIMIT_PER_BRAND_PER_DAY}`, total: `${after.total}/${LIMIT_TOTAL_PER_DAY}` },
        preview: preview ? `attached below as a 512px JPEG (${Math.round(preview.bytes / 1024)} KB)` : "not available; open image_url to check it",
      });
      return preview
        ? { content: [...result.content, { type: "image" as const, data: preview.data, mimeType: "image/jpeg" }] }
        : result;
    },
  );

  server.registerTool(
    "list_images",
    {
      title: "List brand images",
      description:
        "Lists images already generated for a brand (newest first) with url, kind, aspect and subject. Use it to reuse images in PDP sections or product galleries instead of generating new ones.",
      annotations: { readOnlyHint: true },
      inputSchema: z.object({ brand_id: slug }),
    },
    async ({ brand_id }) => {
      await requireBrand(env, brand_id);
      const images = await listImages(env, brand_id);
      return json({ count: images.length, images });
    },
  );

  server.registerTool(
    "set_product_images",
    {
      title: "Set product images",
      description: [
        "Changes a product's image gallery in Shopify after it was created. mode 'replace' (default) swaps the whole gallery for image_urls in that order (first = main image); 'append' adds them to the end.",
        "Images already on the product (its cdn.shopify.com URL or the /img URL it was uploaded from) are kept, not uploaded again, and the gallery is put in the order you pass. So to drop or reorder images, pass the full list you want with mode replace.",
        "Use this after generate_image to put packshot, lifestyle, detail and flatlay shots on the product. Shopify downloads the images asynchronously, so they can take a few seconds to appear on the product page.",
        "Returns the new media ids with their processing status and the pdp_url.",
      ].join(" "),
      annotations: { destructiveHint: true },
      inputSchema: z.object({
        brand_id: slug,
        handle: z.string().min(1).describe("Product handle from create_product"),
        image_urls: z
          .array(httpsUrl)
          .min(1)
          .max(10)
          .describe("Public https image URLs, usually image_url values from generate_image; first is the main image"),
        mode: z.enum(["replace", "append"]).default("replace"),
      }),
    },
    async ({ brand_id, handle, image_urls, mode }) => {
      await getEditableBrand(env, brand_id);
      const product = await getProductMedia(env, handle);
      if (!product) throw new Error(`No product with handle "${handle}".`);
      if (!product.tags.includes(`brand:${brand_id}`)) {
        throw new Error(`Product "${handle}" isn't tagged brand:${brand_id}.`);
      }
      const result = await setProductImages(env, product, image_urls, mode);
      return json({
        handle,
        mode,
        removed: result.removed,
        kept: result.kept,
        media: result.media.map((m) => ({ id: m.id, status: m.status })),
        pdp_url: urls.pdp(brand_id, handle),
      });
    },
  );

  server.registerTool(
    "set_variant_images",
    {
      title: "Attach images to variants",
      description: [
        "Gives each value of one option (usually Colour) its own image, so choosing Tan shows the tan bag and choosing Pine shows the pine sweater.",
        "images maps an option value to an image URL, e.g. { \"Oatmeal\": \"https://…/oatmeal.jpg\", \"Rust\": \"https://…/rust.jpg\" }. Every variant with that value gets the image.",
        "An image that is not already on the product is appended, then this call waits until Shopify marks it READY (a few seconds) before attaching it. Pass an image that is already in the gallery (the /img URL or the Shopify CDN URL) and it is reused, not uploaded again.",
        "Generate one packshot per colour first, using the first packshot as reference_image_urls so only the colour changes. Then call this once with the whole map.",
        "The product page swaps the main image when the shopper picks a variant that has one. Returns the media id and how many variants were covered for each value, plus pdp_url.",
      ].join(" "),
      inputSchema: z.object({
        brand_id: slug,
        handle: z.string().min(1).describe("Product handle from create_product"),
        option_name: z.string().min(1).describe("The option these images illustrate, e.g. Colour"),
        images: z
          .record(z.string().trim().min(1), httpsUrl)
          .describe("Option value to https image URL. One image is applied to every variant with that value."),
      }),
    },
    async ({ brand_id, handle, option_name, images }) => {
      await getEditableBrand(env, brand_id);
      const product = await getProductMedia(env, handle);
      if (!product) throw new Error(`No product with handle "${handle}".`);
      if (!product.tags.includes(`brand:${brand_id}`)) {
        throw new Error(`Product "${handle}" isn't tagged brand:${brand_id}.`);
      }
      const result = await setVariantImages(env, handle, option_name, images);
      return json({ handle, ...result, pdp_url: urls.pdp(brand_id, handle) });
    },
  );
}
