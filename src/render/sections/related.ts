import type { SectionOf } from "../../brand/schema";
import type { BrandProductSummary } from "../../shopify/storefront";
import { esc, formatMoney, shopifyImage } from "../html";
import { sectionHeading } from "./shared";

export function productCard(brandId: string, p: BrandProductSummary): string {
  const href = `/b/${encodeURIComponent(brandId)}/p/${encodeURIComponent(p.handle)}`;
  const price = p.priceRange.minVariantPrice;
  const compare = p.compareAtPriceRange.maxVariantPrice;
  const showCompare = Number(compare.amount) > Number(price.amount);
  const img = p.featuredImage
    ? `<img src="${esc(shopifyImage(p.featuredImage.url, 600))}" alt="" loading="lazy" width="320" height="320">`
    : `<span class="ph"></span>`;
  return `<a class="product-card" href="${esc(href)}">${img}<span class="pc-title">${esc(p.title)}</span><span class="pc-price"><span>From ${esc(
    formatMoney(price.amount, price.currencyCode),
  )}</span>${showCompare ? `<s>${esc(formatMoney(compare.amount, compare.currencyCode))}</s>` : ""}</span></a>`;
}

/** Returns "" when there's nothing to show, so the section disappears. */
export function renderRelated(s: SectionOf<"related">, id: string, brandId: string, related: BrandProductSummary[]): string {
  if (!related.length) return "";
  return `
<section class="sec-related" aria-labelledby="${id}">
  ${sectionHeading(s.heading ?? "You might also like", id)}
  <div class="product-grid">${related.slice(0, 4).map((p) => productCard(brandId, p)).join("")}</div>
</section>`;
}

export const RELATED_CSS = `
.sec-related .product-grid{margin-top:0}
`;
