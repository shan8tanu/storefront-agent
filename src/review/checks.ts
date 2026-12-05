import { contrastRatio, type Brand } from "../brand/schema";
import type { CopyWarning } from "../brand/lint";

/** Pure helpers for review_page: which parts of the page to screenshot, palette contrast, the issue summary. */

export const VIEWPORTS = {
  desktop: { width: 1280, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
  mobile: { width: 375, height: 812, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
} as const;
export type ReviewViewport = keyof typeof VIEWPORTS;

export const SLICE_HEIGHT = 1200;
export const MAX_SLICES = 3;

export interface Slice {
  y: number;
  height: number;
}

/**
 * Up to MAX_SLICES slices of SLICE_HEIGHT px. A page that fits gets consecutive slices from the top.
 * A longer page gets the top, the middle and the bottom, so the agent sees the buy box, the content
 * sections and the end of the page instead of only the first 3,600px.
 */
export function planSlices(pageHeight: number, sliceHeight = SLICE_HEIGHT, max = MAX_SLICES): Slice[] {
  const h = Math.max(1, Math.round(pageHeight));
  if (h <= sliceHeight * max) {
    const out: Slice[] = [];
    for (let y = 0; y < h; y += sliceHeight) out.push({ y, height: Math.min(sliceHeight, h - y) });
    return out;
  }
  const last = h - sliceHeight;
  const ys = max === 1 ? [0] : Array.from({ length: max }, (_, i) => Math.round((last * i) / (max - 1)));
  return ys.map((y) => ({ y, height: sliceHeight }));
}

export interface ContrastWarning {
  pair: string;
  ratio: number;
  where: string;
}

/** Palette pairs the templates actually use for text, beyond the two create_brand enforces. */
const TEXT_PAIRS: { fg: keyof Brand["palette"]; bg: keyof Brand["palette"]; where: string }[] = [
  { fg: "text", bg: "bg", where: "body text" },
  { fg: "onPrimary", bg: "primary", where: "Add to cart button" },
  { fg: "muted", bg: "bg", where: "secondary text (subtitle, fine print)" },
  { fg: "muted", bg: "surface", where: "secondary text on cards" },
  { fg: "text", bg: "surface", where: "text on cards and the cart drawer" },
  { fg: "text", bg: "accent", where: "sale badge and icon circles" },
  { fg: "sale", bg: "bg", where: "sale price and error messages" },
];

export function paletteContrastWarnings(palette: Brand["palette"], min = 4.5): ContrastWarning[] {
  return TEXT_PAIRS.flatMap(({ fg, bg, where }) => {
    const ratio = Math.round(contrastRatio(palette[fg], palette[bg]) * 100) / 100;
    return ratio < min ? [{ pair: `${fg} ${palette[fg]} on ${bg} ${palette[bg]}`, ratio, where }] : [];
  });
}

export interface PageMetrics {
  pageHeight: number;
  scrollWidth: number;
  viewportWidth: number;
  overflowing: { element: string; right: number }[];
  brokenImages: string[];
  unloadedImages: string[];
  galleryImages: number;
  sections: number;
  title: string;
  addToCart: "enabled" | "disabled" | "missing";
}

export interface ReviewFindings {
  consoleErrors: string[];
  failedRequests: { url: string; status?: number; error?: string }[];
  blockedRequests: string[];
  metrics: PageMetrics;
  contrast: ContrastWarning[];
  copy: CopyWarning[];
}

/** One line per problem, worst first, so the agent can act without reading the whole JSON. */
export function summarise(f: ReviewFindings, viewport: ReviewViewport): string[] {
  const m = f.metrics;
  const out: string[] = [];
  if (m.addToCart !== "enabled") out.push(`Add to cart button is ${m.addToCart}.`);
  if (f.consoleErrors.length) out.push(`${f.consoleErrors.length} console error(s), first: ${f.consoleErrors[0]}`);
  if (m.brokenImages.length) out.push(`${m.brokenImages.length} broken image(s): fix the URLs with set_product_images or update_pdp.`);
  if (m.unloadedImages.length) out.push(`${m.unloadedImages.length} image(s) still loading after the wait (Shopify may still be processing them).`);
  if (f.failedRequests.length) out.push(`${f.failedRequests.length} failed request(s), first: ${f.failedRequests[0].url}`);
  if (f.blockedRequests.length) out.push(`${f.blockedRequests.length} request(s) to hosts outside the allowlist (third-party resources in the page).`);
  if (m.scrollWidth > m.viewportWidth + 1) {
    out.push(
      `Horizontal overflow at ${m.viewportWidth}px: page is ${m.scrollWidth}px wide${m.overflowing[0] ? `, widest: ${m.overflowing[0].element}` : ""}.`,
    );
  }
  if (f.contrast.length) out.push(`${f.contrast.length} low-contrast colour pair(s): adjust the palette with update_brand.`);
  if (f.copy.length) out.push(`${f.copy.length} copy warning(s): fix with update_brand, update_product or update_pdp.`);
  if (m.sections < 5 || m.sections > 7) out.push(`${m.sections} content sections; the playbook asks for 5 to 7.`);
  if (m.galleryImages < 3) out.push(`Only ${m.galleryImages} gallery image(s); aim for 4 to 6.`);
  if (!out.length) out.push(`No problems found on ${viewport}. Still look at the screenshots for layout and image quality.`);
  return out;
}
