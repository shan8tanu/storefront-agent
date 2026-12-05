import type { Brand } from "../../brand/schema";
import type { BrandProductSummary, StorefrontProduct } from "../../shopify/storefront";
import { esc, shopifyImage, shopifySrcset } from "../html";

export interface SectionContext {
  brand: Brand;
  product: StorefrontProduct;
  /** Other products from the same brand, already excluding the current one. */
  related: BrandProductSummary[];
}

export function paragraphs(text: string): string {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export function sectionHeading(text: string | undefined, id: string): string {
  return text ? `<h2 class="display section-title" id="${id}">${esc(text)}</h2>` : "";
}

export function sectionImage(url: string, alt: string, sizes: string, eager = false): string {
  const isShopify = new URL(url).hostname === "cdn.shopify.com";
  const src = isShopify ? shopifyImage(url, 1000) : url;
  const srcset = isShopify ? ` srcset="${esc(shopifySrcset(url))}" sizes="${esc(sizes)}"` : "";
  return `<img src="${esc(src)}"${srcset} alt="${esc(alt)}" ${eager ? "" : `loading="lazy" `}decoding="async">`;
}

export const SHARED_CSS = `
.sections{display:grid;grid-template-columns:minmax(0,1fr);gap:clamp(4rem,9vw,7rem);margin-top:clamp(4rem,9vw,7rem)}
.sections:empty{display:none}
.section-title{font-size:calc(clamp(2rem,6.5vw,3.25rem) * var(--scale));margin:0 0 1.75rem;max-width:20ch}
.section-body p{margin:0 0 1rem;max-width:62ch}
.section-body p:last-child{margin-bottom:0}
`;
