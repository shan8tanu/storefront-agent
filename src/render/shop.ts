import type { Brand } from "../brand/schema";
import type { Env } from "../env";
import type { BrandProductSummary } from "../shopify/storefront";
import { esc } from "./html";
import { renderLayout } from "./layout";
import { productCard } from "./sections/related";

const CSS = `
.shop{padding:clamp(2.5rem,7vw,4.5rem) 0 1rem}
.shop h1{font-size:calc(clamp(2.75rem,10vw,5rem) * var(--scale));margin:0 0 .5rem}
.shop-tagline{color:var(--muted);font-size:1.1rem;margin:0;max-width:36rem}
`;

export function renderShop(env: Env, brand: Brand, products: BrandProductSummary[]): string {
  return renderLayout({
    env,
    brand,
    title: `Shop | ${brand.name}`,
    description: brand.tagline,
    css: CSS,
    body: `
<section class="container shop">
  <h1 class="display">Shop ${esc(brand.name)}</h1>
  <p class="shop-tagline">${esc(brand.tagline)}</p>
  ${products.length ? `<div class="product-grid">${products.map((p) => productCard(brand.id, p)).join("")}</div>` : `<p>New products are on their way.</p>`}
</section>`,
  });
}
