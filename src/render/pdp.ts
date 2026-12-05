import type { Brand, PdpConfig } from "../brand/schema";
import type { Env } from "../env";
import type { BrandProductSummary, StorefrontProduct } from "../shopify/storefront";
import { esc, formatMoney, numericId, percentOff, scriptJson, shopifyImage, shopifySrcset } from "./html";
import { brandIcon, icons } from "./icons";
import { renderLayout, spinner } from "./layout";
import { sanitizeHtml } from "./sanitize-html";
import { renderSections } from "./sections";

const PDP_CSS = `
.pdp{padding-top:1.25rem}
.buybox{display:grid;gap:1.75rem}
@media (min-width:900px){.pdp{padding-top:2.5rem}.buybox{grid-template-columns:minmax(0,1.12fr) minmax(0,.88fr);gap:3.5rem;align-items:start}}
.gallery{min-width:0}
.gallery-track{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scroll-behavior:smooth;overscroll-behavior-x:contain;aspect-ratio:1/1;border-radius:var(--radius-card);background:var(--surface);border:var(--border-w) solid var(--border);scrollbar-width:none}
.gallery-track::-webkit-scrollbar{display:none}
.slide{flex:0 0 100%;margin:0;scroll-snap-align:center;scroll-snap-stop:always}
.slide img{width:100%;height:100%;object-fit:cover}
.slide-empty{display:grid;place-items:center;width:100%;height:100%;font-family:var(--font-display);font-size:2rem;color:var(--muted);text-transform:var(--display-case)}
.thumbs{display:flex;gap:.6rem;margin-top:.8rem;overflow-x:auto;scrollbar-width:none;padding:2px}
.thumb{flex:0 0 68px;height:68px;padding:0;border:2px solid transparent;border-radius:12px;overflow:hidden;background:var(--surface);cursor:pointer;opacity:.7;transition:opacity .15s,border-color .15s}
.thumb:hover{opacity:1}
.thumb[aria-current="true"]{border-color:var(--text);opacity:1}
.thumb img{width:100%;height:100%;object-fit:cover}
.dots{display:flex;justify-content:center;gap:.4rem;margin-top:.75rem}
.dot{width:.5rem;height:.5rem;border-radius:999px;background:var(--border);transition:width .2s,background-color .2s}
.dot.is-active{width:1.25rem;background:var(--text)}
@media (min-width:900px){.dots{display:none}.info{position:sticky;top:88px}}
@media (max-width:899px){.thumbs{display:none}}

.kicker{margin:0;font-size:.8rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--primary)}
.info{container-type:inline-size}
.title{font-size:min(calc(clamp(2.6rem,10vw,4.25rem) * var(--scale)),calc(100cqi / (var(--title-chars,8) * var(--title-char-w))));margin:.4rem 0 .6rem}
.subtitle{margin:0 0 1.25rem;color:var(--muted);font-size:1.05rem;font-weight:500}
.price-row{display:flex;align-items:center;flex-wrap:wrap;gap:.35rem .8rem;min-height:2.5rem}
.price{font-size:1.85rem;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.compare{color:var(--muted);font-size:1.15rem;font-variant-numeric:tabular-nums}
[data-empty]{visibility:hidden}
.tax-note{margin:.2rem 0 1.75rem}

.option{border:0;padding:0;margin:0 0 1.35rem;min-width:0}
.option legend{padding:0;margin-bottom:.65rem;font-weight:700}
.option legend span{font-weight:500;color:var(--muted)}
.chips{display:flex;flex-wrap:wrap;gap:.55rem}

.qty-row{display:flex;align-items:center;gap:1rem;margin:1.6rem 0 1.25rem}
.qty-label{font-weight:700}
.stepper-lg{height:3rem}
.stepper-lg button{width:3rem}
.stepper-lg .qty{width:3rem;border:0;background:transparent;text-align:center;font-weight:700;font-size:1.05rem;-moz-appearance:textfield;appearance:textfield}
.stepper-lg .qty::-webkit-inner-spin-button,.stepper-lg .qty::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.actions{display:grid;gap:.85rem}
@media (min-width:520px){.actions{grid-template-columns:1fr 1fr}}

.trust{list-style:none;margin:1.75rem 0;padding:0;display:grid;grid-template-columns:repeat(var(--trust-cols,3),1fr);gap:.6rem}
.trust li{display:flex;flex-direction:column;align-items:center;gap:.5rem;text-align:center;padding:.9rem .5rem;border-radius:var(--radius-card);background:var(--surface);border:var(--border-w) solid var(--border);font-size:.8125rem;font-weight:500;line-height:1.3}
.trust-icon{display:grid;place-items:center;width:1.9rem;height:1.9rem;border-radius:999px;background:var(--accent);color:var(--text)}
.description{border-top:var(--border-w) solid var(--border);padding-top:1.5rem}
.description h2{font-size:1.6rem;margin:0 0 .85rem}
.prose{color:color-mix(in srgb,var(--text) 85%,var(--bg))}
.prose p{margin:0 0 .9rem}
.prose ul{margin:0 0 .9rem;padding-left:1.15rem}
.prose li{margin-bottom:.35rem}

.sticky-atc{position:fixed;left:0;right:0;bottom:0;z-index:40;display:flex;align-items:center;gap:.75rem;padding:.65rem 1rem calc(.65rem + env(safe-area-inset-bottom));background:var(--surface);border-top:var(--border-w) solid var(--border);box-shadow:0 -10px 30px rgb(0 0 0 / .08);transform:translateY(110%);transition:transform .25s ease}
.sticky-atc.is-visible{transform:none}
.sticky-atc img{width:48px;height:48px;border-radius:10px;object-fit:cover;flex:none;background:var(--bg)}
.sticky-meta{flex:1;min-width:0;line-height:1.25}
.sticky-title{display:block;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sticky-sub{display:block;font-size:.875rem;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sticky-atc .btn{min-height:2.75rem;padding:.55rem 1.25rem;box-shadow:0 3px 0 var(--text)}
@media (min-width:900px){.sticky-atc{display:none}}
`;

interface ClientVariant {
  id: string;
  numericId: string;
  title: string;
  available: boolean;
  price: { amount: string; currencyCode: string };
  compareAtPrice: { amount: string; currencyCode: string } | null;
  options: Record<string, string>;
  image: string | null;
}

function pickInitialVariant(variants: ClientVariant[], requested: string | undefined): ClientVariant {
  return (
    (requested && variants.find((v) => v.numericId === requested)) ||
    variants.find((v) => v.available) ||
    variants[0]
  );
}

function subtitleFor(p: StorefrontProduct): string {
  const type = p.productType.toLowerCase();
  const pretty = p.tags
    .filter((t) => !t.includes(":") && t.toLowerCase() !== type)
    .slice(0, 3)
    .map((t) => t.replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase()));
  return pretty.length ? pretty.join(" · ") : p.productType;
}

const longestWord = (s: string) => Math.max(6, ...s.split(/\s+/).map((w) => [...w].length));

function plainText(html: string, max = 160): string {
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function chipDisabled(variants: ClientVariant[], selected: ClientVariant, option: string, value: string): boolean {
  const target = { ...selected.options, [option]: value };
  const match = variants.find((v) => Object.entries(target).every(([k, val]) => v.options[k] === val));
  return !match || (!match.available && match !== selected);
}

export interface PdpRenderInput {
  env: Env;
  brand: Brand;
  product: StorefrontProduct;
  pdp: PdpConfig | null;
  related: BrandProductSummary[];
  requestedVariant?: string;
}

function trustList(brand: Brand): string {
  const points = brand.trustPoints;
  if (!points.length) return "";
  const cols = points.length === 4 ? 2 : points.length;
  return `<ul class="trust" style="--trust-cols:${cols}">${points
    .map((t) => `<li><span class="trust-icon">${brandIcon(t.icon, 16)}</span>${esc(t.label)}</li>`)
    .join("")}</ul>`;
}

export function renderPdp({ env, brand, product, pdp, related, requestedVariant }: PdpRenderInput): string {
  const variants: ClientVariant[] = product.variants.nodes.map((v) => ({
    id: v.id,
    numericId: numericId(v.id),
    title: v.title,
    available: v.availableForSale,
    price: v.price,
    compareAtPrice: v.compareAtPrice,
    options: Object.fromEntries(v.selectedOptions.map((o) => [o.name, o.value])),
    image: v.image?.url ?? null,
  }));
  const selected = pickInitialVariant(variants, requestedVariant);
  // Sanitise at render time too: the description can be edited in Shopify admin, not only via create_product.
  const descriptionHtml = sanitizeHtml(product.descriptionHtml);
  // Lead with the selected variant's image so the first paint matches the selected colour.
  const images = (() => {
    const nodes = product.images.nodes;
    if (!selected.image) return nodes;
    const path = (url: string) => {
      try {
        return new URL(url).pathname;
      } catch {
        return url;
      }
    };
    const idx = nodes.findIndex((img) => path(img.url) === path(selected.image!));
    if (idx <= 0) return nodes;
    return [nodes[idx], ...nodes.slice(0, idx), ...nodes.slice(idx + 1)];
  })();
  const off = percentOff(selected.price.amount, selected.compareAtPrice?.amount);
  const hasRealOptions = !(product.options.length === 1 && product.options[0].optionValues.length === 1);

  const slides = images.length
    ? images
        .map(
          (img, i) => `
      <figure class="slide" aria-roledescription="slide" aria-label="${i + 1} of ${images.length}">
        <img src="${esc(shopifyImage(img.url, 800))}" srcset="${esc(shopifySrcset(img.url))}"
          sizes="(min-width: 1200px) 640px, (min-width: 900px) 55vw, 100vw"
          alt="${esc(img.altText ?? product.title)}" width="${img.width ?? 1200}" height="${img.height ?? 1200}"
          ${i === 0 ? `fetchpriority="high"` : `loading="lazy"`} decoding="async">
      </figure>`,
        )
        .join("")
    : `<div class="slide"><div class="slide-empty">${esc(brand.name)}</div></div>`;

  const thumbs =
    images.length > 1
      ? `<div class="thumbs" role="group" aria-label="Choose image">${images
          .map(
            (img, i) => `
        <button type="button" class="thumb" data-thumb="${i}" aria-label="Show image ${i + 1} of ${images.length}" aria-current="${i === 0}">
          <img src="${esc(shopifyImage(img.url, 160))}" alt="" width="68" height="68" loading="lazy">
        </button>`,
          )
          .join("")}</div>
      <div class="dots" aria-hidden="true">${images.map((_, i) => `<span class="dot${i === 0 ? " is-active" : ""}" data-dot="${i}"></span>`).join("")}</div>`
      : "";

  const optionFields = hasRealOptions
    ? product.options
        .map(
          (opt) => `
      <fieldset class="option" data-option="${esc(opt.name)}">
        <legend>${esc(opt.name)}: <span data-option-value>${esc(selected.options[opt.name] ?? "")}</span></legend>
        <div class="chips">${opt.optionValues
          .map(({ name: value }) => {
            const pressed = selected.options[opt.name] === value;
            const disabled = chipDisabled(variants, selected, opt.name, value);
            return `<button type="button" class="chip" data-value="${esc(value)}" aria-pressed="${pressed}"${disabled ? " disabled" : ""}>${esc(value)}</button>`;
          })
          .join("")}</div>
      </fieldset>`,
        )
        .join("")
    : "";

  const firstImage = images[0]?.url;
  const soldOut = !selected.available;
  const subtitle = pdp?.subtitle || subtitleFor(product);
  const sections = renderSections(pdp?.sections ?? [], { brand, product, related });

  const body = `
<div class="container pdp">
  <section class="buybox" aria-labelledby="product-title">
    <div class="gallery" data-gallery>
      <div class="gallery-track" data-gallery-track role="region" aria-roledescription="carousel" aria-label="Product images" tabindex="0">${slides}</div>
      ${thumbs}
    </div>

    <div class="info">
      <p class="kicker">${esc(product.vendor)}</p>
      <h1 class="display title" id="product-title" style="--title-chars:${longestWord(product.title)}">${esc(product.title)}</h1>
      ${subtitle ? `<p class="subtitle">${esc(subtitle)}</p>` : ""}

      <div class="price-row">
        <span class="price" data-price>${esc(formatMoney(selected.price.amount, selected.price.currencyCode))}</span>
        <s class="compare" data-compare${off ? "" : " data-empty"}><span class="visually-hidden">Regular price </span><span data-compare-value>${
          selected.compareAtPrice ? esc(formatMoney(selected.compareAtPrice.amount, selected.compareAtPrice.currencyCode)) : ""
        }</span></s>
        <span class="badge" data-badge${off ? "" : " data-empty"}>${off ? `${off}% OFF` : ""}</span>
      </div>
      <p class="fine tax-note">Shipping and taxes calculated at checkout.</p>

      <form data-product-form novalidate>
        ${optionFields}
        <div class="qty-row">
          <span class="qty-label" id="qty-label">Quantity</span>
          <div class="stepper stepper-lg" role="group" aria-labelledby="qty-label">
            <button type="button" data-qty-dec aria-label="Decrease quantity" disabled>${icons.minus}</button>
            <input class="qty" type="number" inputmode="numeric" min="1" max="99" value="1" data-qty aria-label="Quantity">
            <button type="button" data-qty-inc aria-label="Increase quantity">${icons.plus}</button>
          </div>
        </div>
        <div class="actions" data-actions>
          <button type="submit" class="btn btn-primary" data-add${soldOut ? " disabled" : ""}><span class="btn-label">${soldOut ? "Sold out" : "Add to cart"}</span>${spinner}</button>
          <button type="button" class="btn btn-secondary" data-buy-now${soldOut ? " disabled" : ""}><span class="btn-label">Buy now</span>${spinner}</button>
        </div>
        <p class="form-error" role="alert" data-form-error hidden></p>
      </form>

      ${trustList(brand)}

      <div class="description">
        <h2 class="display">The details</h2>
        <div class="prose">${descriptionHtml}</div>
      </div>
    </div>
  </section>

  <div id="sections" class="sections">${sections.html}</div>
</div>

<div class="sticky-atc" data-sticky aria-hidden="true" inert>
  ${firstImage ? `<img src="${esc(shopifyImage(firstImage, 120))}" alt="" width="48" height="48" loading="lazy">` : ""}
  <div class="sticky-meta">
    <span class="sticky-title">${esc(product.title)}</span>
    <span class="sticky-sub"><span data-sticky-price>${esc(formatMoney(selected.price.amount, selected.price.currencyCode))}</span>${
      hasRealOptions ? ` · <span data-sticky-variant>${esc(selected.title)}</span>` : ""
    }</span>
  </div>
  <button type="button" class="btn btn-primary" data-sticky-add${soldOut ? " disabled" : ""}><span class="btn-label">${soldOut ? "Sold out" : "Add to cart"}</span>${spinner}</button>
</div>`;

  const clientProduct = {
    handle: product.handle,
    title: product.title,
    options: product.options.map((o) => o.name),
    images: images.map((i) => i.url),
    variants,
    selectedId: selected.id,
  };

  return renderLayout({
    env,
    brand,
    title: `${product.title} | ${brand.name}`,
    description: plainText(descriptionHtml),
    image: firstImage ? shopifyImage(firstImage, 1200) : undefined,
    css: PDP_CSS + sections.css,
    body,
    tail: `<script type="application/json" id="bf-product">${scriptJson(clientProduct)}</script>`,
  });
}
