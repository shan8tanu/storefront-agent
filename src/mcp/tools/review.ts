import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { lintCopy, type CopyWarning } from "../../brand/lint";
import { slug } from "../../brand/schema";
import { getBrand, getPdp } from "../../brand/store";
import type { Env } from "../../env";
import { paletteContrastWarnings, summarise, VIEWPORTS, type ReviewViewport } from "../../review/checks";
import { checkReviewQuota, recordReview, renderAndCheck, REVIEW_LIMIT_PER_DAY } from "../../review/review";
import { getProductByHandle } from "../../shopify/storefront";
import type { Urls } from "../urls";

const prefixed = (warnings: CopyWarning[], prefix: string) => warnings.map((w) => ({ ...w, where: `${prefix}.${w.where}` }));

export function registerReviewTools(server: McpServer, env: Env, urls: Urls) {
  server.registerTool(
    "review_page",
    {
      title: "Review the live product page",
      description: [
        "Opens the live product page in a real browser (Cloudflare Browser Run) and returns what a reviewer would check.",
        `viewport: desktop (1280px wide) or mobile (375px, touch). Returns up to 3 JPEG screenshots of about 1200px each as image content (the whole page if it fits, otherwise the top, middle and bottom), plus JSON checks:`,
        "console errors, failed requests, broken or unloaded images, horizontal overflow (page wider than the screen, with the widest elements), low-contrast palette pairs, copy_warnings for the brand, page and product, the section count and gallery size.",
        "`summary` lists the problems worst first. Look at the screenshots too: they show layout and image problems the checks can't, such as a wrong label or a crowded section.",
        "Use it after build_pdp, once for desktop and once for mobile; fix what it finds with update_pdp, update_brand, update_product or set_product_images, then review again (at most 2 rounds).",
        `Read-only, works on any brand including showcase brands. Takes 10 to 30 s. Limit: ${REVIEW_LIMIT_PER_DAY} reviews per UTC day across all brands.`,
      ].join(" "),
      annotations: { readOnlyHint: true, openWorldHint: true },
      inputSchema: z.object({
        brand_id: slug,
        handle: z.string().min(1).describe("Product handle from create_product"),
        viewport: z.enum(["desktop", "mobile"]).default("desktop"),
      }),
    },
    async ({ brand_id, handle, viewport }) => {
      const brand = await getBrand(env, brand_id);
      if (!brand) throw new Error(`No brand "${brand_id}". Call list_brands to see existing ids.`);
      const [product, pdp] = await Promise.all([getProductByHandle(env, handle), getPdp(env, brand_id, handle)]);
      if (!product) throw new Error(`No product "${handle}" is visible on the storefront.`);
      if (!product.tags.includes(`brand:${brand_id}`)) {
        throw new Error(`Product "${handle}" belongs to a different brand (it isn't tagged brand:${brand_id}).`);
      }

      const used = await checkReviewQuota(env);
      const pdpUrl = urls.pdp(brand_id, handle);
      const result = await renderAndCheck(env, pdpUrl, viewport as ReviewViewport).catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        if (/429|rate limit|too many/i.test(message)) {
          throw new Error("Browser Run is rate limiting new browsers right now. Wait a few seconds and call review_page again.");
        }
        if (/timeout/i.test(message)) {
          throw new Error(`The page took too long to load in the browser (${message}). Check pdp_url opens, then try once more.`);
        }
        throw new Error(`The browser review failed: ${message}`);
      });
      const reviewsToday = await recordReview(env, used);

      const contrast = paletteContrastWarnings(brand.palette);
      const copy = [
        ...prefixed(lintCopy(brand), "brand"),
        ...(pdp ? prefixed(lintCopy({ subtitle: pdp.subtitle, sections: pdp.sections }), "page") : []),
        ...prefixed(
          lintCopy({ title: product.title, description_html: product.descriptionHtml, product_type: product.productType }),
          "product",
        ),
      ];
      const findings = {
        consoleErrors: result.consoleErrors,
        failedRequests: result.failedRequests,
        blockedRequests: result.blockedRequests,
        metrics: result.metrics,
        contrast,
        copy,
      };
      const m = result.metrics;
      const report = {
        pdp_url: pdpUrl,
        viewport: { name: viewport, width: VIEWPORTS[viewport].width },
        summary: summarise(findings, viewport),
        page_height: m.pageHeight,
        screenshots_note: "Fixed-position bars (the mobile sticky add to cart, an open cart drawer) are hidden in the screenshots; they are not part of the page flow.",
        screenshots: result.slices.map((s, i) => ({ image: i + 1, from_y: s.y, to_y: s.y + s.height, kb: Math.round(s.bytes / 1024) })),
        checks: {
          add_to_cart: m.addToCart,
          title: m.title,
          sections: m.sections,
          gallery_images: m.galleryImages,
          console_errors: result.consoleErrors.slice(0, 10),
          failed_requests: result.failedRequests,
          blocked_requests: result.blockedRequests,
          broken_images: m.brokenImages,
          unloaded_images: m.unloadedImages,
          horizontal_overflow: m.scrollWidth > m.viewportWidth + 1 ? { page_width: m.scrollWidth, widest: m.overflowing } : null,
          contrast_warnings: contrast,
          copy_warnings: copy.slice(0, 30),
        },
        browser_seconds: Math.round(result.browserMs / 100) / 10,
        reviews_today: `${reviewsToday}/${REVIEW_LIMIT_PER_DAY}`,
      };
      return {
        content: [
          { type: "text" as const, text: JSON.stringify(report, null, 2) },
          ...result.slices.map((s) => ({ type: "image" as const, data: s.jpegBase64, mimeType: "image/jpeg" })),
        ],
      };
    },
  );
}
