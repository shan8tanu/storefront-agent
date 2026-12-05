import type { McpServer } from "@modelcontextprotocol/server";
import { RESOURCE_MIME_TYPE, registerAppResource } from "@modelcontextprotocol/ext-apps/server";
import type { Brand } from "../brand/schema";
import { MCP_APP_JS_PATH } from "../render/assets";
import { formatMoney, numericId, percentOff, shopifyImage } from "../render/html";
import { googleFontsHrefs } from "../render/theme";
import type { StorefrontProduct } from "../shopify/storefront";
import type { Urls } from "./urls";

/**
 * MCP Apps product card: a small interactive view of the product shown inside the chat, in clients that
 * support MCP Apps (io.modelcontextprotocol/ui). build_pdp and get_product link to it through
 * _meta.ui.resourceUri and send the card data as structuredContent; their text content stays the same, so
 * clients without MCP Apps see exactly what they saw before.
 *
 * The HTML is self-contained except for the MCP Apps client (App class), which this server serves from its
 * own origin (/assets/mcp-app.js). Images come from cdn.shopify.com. Both are declared in the CSP.
 * No secrets: the card only renders the tool result it is handed.
 */

export const PRODUCT_CARD_URI = "ui://storefront-agent/product-card.html";

export interface ProductCardData {
  brand: {
    name: string;
    palette: Pick<Brand["palette"], "bg" | "surface" | "text" | "muted" | "primary" | "onPrimary" | "border" | "accent">;
    displayFont: string;
    /** Google Fonts stylesheet for the display font. */
    fontHref?: string;
  };
  product: {
    title: string;
    subtitle?: string;
    images: string[];
    options: { name: string; values: string[] }[];
    variants: {
      id: string;
      title: string;
      options: Record<string, string>;
      price: string;
      compareAt?: string;
      percentOff?: number;
      available: boolean;
      image?: string;
    }[];
  };
  links: { pdp: string; style: string; shop: string };
}

/** Card data from the brand, the storefront product and (optionally) the page subtitle. */
export function productCardData(brand: Brand, product: StorefrontProduct, urls: Urls, subtitle?: string): ProductCardData {
  const p = brand.palette;
  return {
    brand: {
      name: brand.name,
      palette: { bg: p.bg, surface: p.surface, text: p.text, muted: p.muted, primary: p.primary, onPrimary: p.onPrimary, border: p.border, accent: p.accent },
      displayFont: brand.typography.display.family,
      fontHref: googleFontsHrefs(brand)[0],
    },
    product: {
      title: product.title,
      subtitle,
      images: product.images.nodes.slice(0, 6).map((i) => shopifyImage(i.url, 640)),
      options: product.options
        .filter((o) => !(o.name === "Title" && o.optionValues.length === 1))
        .map((o) => ({ name: o.name, values: o.optionValues.map((v) => v.name) })),
      variants: product.variants.nodes.map((v) => {
        const off = percentOff(v.price.amount, v.compareAtPrice?.amount);
        return {
          id: numericId(v.id),
          title: v.title,
          options: Object.fromEntries(v.selectedOptions.map((o) => [o.name, o.value])),
          price: formatMoney(v.price.amount, v.price.currencyCode),
          ...(off > 0 && v.compareAtPrice && { compareAt: formatMoney(v.compareAtPrice.amount, v.compareAtPrice.currencyCode), percentOff: off }),
          available: v.availableForSale,
          ...(v.image && { image: shopifyImage(v.image.url, 640) }),
        };
      }),
    },
    links: { pdp: urls.pdp(brand.id, product.handle), style: urls.style(brand.id), shop: urls.shop(brand.id) },
  };
}

/** Claude serves each MCP App from a stable sandbox origin derived from the server URL. */
export async function claudeAppDomain(mcpUrl: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(mcpUrl));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 32)}.claudemcpcontent.com`;
}

const CARD_CSS = `
*{box-sizing:border-box}
html,body{margin:0}
body{font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg,#fff);color:var(--text,#111)}
.card{display:grid;gap:1rem;padding:1rem;border:1px solid var(--border,#ddd);border-radius:14px;background:var(--bg,#fff)}
@media (min-width:560px){.card{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}}
.main{width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:10px;background:var(--surface,#f4f4f4);display:block}
.thumbs{display:flex;gap:.4rem;margin-top:.5rem;overflow-x:auto;scrollbar-width:none}
.thumbs::-webkit-scrollbar{display:none}
.thumbs button{flex:0 0 52px;height:52px;padding:0;border:2px solid transparent;border-radius:8px;overflow:hidden;background:none;cursor:pointer}
.thumbs button[aria-current=true]{border-color:var(--text,#111)}
.thumbs img{width:100%;height:100%;object-fit:cover;display:block}
.brand{margin:0;font-size:.75rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--primary,#111)}
h1{margin:.2rem 0 .25rem;font-size:1.6rem;line-height:1.1;font-family:var(--display),system-ui,sans-serif}
.sub{margin:0 0 .6rem;color:var(--muted,#555);font-size:.9rem}
.price{display:flex;align-items:center;gap:.5rem;margin:.4rem 0 .8rem;font-variant-numeric:tabular-nums}
.price strong{font-size:1.25rem}
.price s{color:var(--muted,#555)}
.badge{font-size:.72rem;font-weight:700;padding:.15rem .5rem;border-radius:999px;background:var(--accent,#eee);color:var(--text,#111)}
.opt{margin:0 0 .6rem}
.opt-label{font-size:.8rem;font-weight:600;margin:0 0 .3rem}
.chips{display:flex;flex-wrap:wrap;gap:.35rem}
.chip{font:inherit;font-size:.85rem;padding:.35rem .75rem;border-radius:999px;border:1px solid var(--border,#ccc);background:var(--surface,#fff);color:var(--text,#111);cursor:pointer}
.chip[aria-pressed=true]{background:var(--text,#111);color:var(--bg,#fff);border-color:var(--text,#111)}
.chip:disabled{opacity:.4;cursor:not-allowed;text-decoration:line-through}
.actions{display:grid;gap:.5rem;margin-top:.9rem}
.btn{font:inherit;font-weight:600;padding:.65rem 1rem;border-radius:10px;cursor:pointer;text-align:center;text-decoration:none}
.btn-primary{background:var(--primary,#111);color:var(--onPrimary,#fff);border:1px solid var(--primary,#111)}
.btn-secondary{background:transparent;color:var(--text,#111);border:1px solid var(--text,#111)}
.note{font-size:.78rem;color:var(--muted,#555);margin:.6rem 0 0}
.empty{padding:1rem;color:#555}
`;

/** The card view. Data arrives as the tool result's structuredContent; everything is built with textContent. */
export function productCardHtml(origin: string): string {
  const appJs = `${origin}${MCP_APP_JS_PATH}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Product</title>
<style>${CARD_CSS}</style>
</head>
<body>
<div id="root"><p class="empty">Loading the product…</p></div>
<script type="module">
import { App } from ${JSON.stringify(appJs)};

const root = document.getElementById("root");
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const safeUrl = (u) => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : null; } catch { return null; } };
const app = new App({ name: "storefront-agent-product-card", version: "1.0.0" }, {}, { autoResize: true });

async function open(url) {
  const href = safeUrl(url);
  if (!href) return;
  try {
    const r = await app.openLink({ url: href });
    if (!r || !r.isError) return;
  } catch {}
  window.open(href, "_blank", "noopener");
}

function render(data) {
  if (!data || !data.product) return;
  const { brand, product, links } = data;
  const s = document.documentElement.style;
  for (const [k, v] of Object.entries(brand.palette || {})) if (/^#[0-9a-fA-F]{3,6}$/.test(v)) s.setProperty("--" + k, v);
  s.setProperty("--display", JSON.stringify(String(brand.displayFont || "")));
  const fontHref = safeUrl(brand.fontHref);
  if (fontHref && fontHref.startsWith("https://fonts.googleapis.com/")) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = fontHref;
    document.head.append(link);
  }

  const variants = product.variants || [];
  let current = variants.find((v) => v.available) || variants[0];
  const images = (product.images || []).map(safeUrl).filter(Boolean);

  root.replaceChildren();
  const card = el("div", "card");
  const media = el("div");
  const main = el("img", "main");
  main.alt = product.title;
  const thumbs = el("div", "thumbs");
  const show = (url) => {
    const u = safeUrl(url);
    if (!u) return;
    main.src = u;
    for (const b of thumbs.children) b.setAttribute("aria-current", String(b.dataset.src === u));
  };
  images.forEach((u, i) => {
    const b = el("button");
    b.type = "button";
    b.dataset.src = u;
    b.setAttribute("aria-label", "Show image " + (i + 1));
    const t = el("img"); t.src = u; t.alt = ""; b.append(t);
    b.addEventListener("click", () => show(u));
    thumbs.append(b);
  });
  media.append(main);
  if (images.length > 1) media.append(thumbs);

  const info = el("div");
  info.append(el("p", "brand", brand.name), el("h1", null, product.title));
  if (product.subtitle) info.append(el("p", "sub", product.subtitle));
  const price = el("div", "price");
  info.append(price);

  const chipGroups = [];
  for (const opt of product.options || []) {
    const box = el("div", "opt");
    const label = el("p", "opt-label");
    const chips = el("div", "chips");
    for (const value of opt.values) {
      const c = el("button", "chip", value);
      c.type = "button";
      c.addEventListener("click", () => {
        const want = { ...current.options, [opt.name]: value };
        const match = variants.find((v) => Object.entries(want).every(([k, val]) => v.options[k] === val))
          || variants.find((v) => v.options[opt.name] === value);
        if (match) { current = match; update(); }
      });
      chips.append(c);
    }
    box.append(label, chips);
    info.append(box);
    chipGroups.push({ opt, label, chips });
  }

  const actions = el("div", "actions");
  const pdpBtn = el("button", "btn btn-primary", "Open product page");
  const styleBtn = el("button", "btn btn-secondary", "Open style guide");
  pdpBtn.type = styleBtn.type = "button";
  pdpBtn.addEventListener("click", () => open(links.pdp + (current ? "?variant=" + encodeURIComponent(current.id) : "")));
  styleBtn.addEventListener("click", () => open(links.style));
  actions.append(pdpBtn, styleBtn);
  info.append(actions, el("p", "note", "Add to cart and checkout happen on the product page (Shopify checkout)."));

  function update() {
    if (!current) return;
    price.replaceChildren(el("strong", null, current.price));
    if (current.compareAt) price.append(el("s", null, current.compareAt), el("span", "badge", current.percentOff + "% off"));
    if (!current.available) price.append(el("span", "badge", "Sold out"));
    for (const g of chipGroups) {
      g.label.textContent = g.opt.name + ": " + (current.options[g.opt.name] || "");
      for (const c of g.chips.children) {
        const v = c.textContent;
        c.setAttribute("aria-pressed", String(current.options[g.opt.name] === v));
        const want = { ...current.options, [g.opt.name]: v };
        const exists = variants.some((x) => Object.entries(want).every(([k, val]) => x.options[k] === val) && x.available);
        c.disabled = !exists && current.options[g.opt.name] !== v;
      }
    }
    show(current.image || images[0]);
  }

  card.append(media, info);
  root.append(card);
  update();
}

app.ontoolresult = (result) => render(result && result.structuredContent && result.structuredContent.product_card);
app.connect().catch(() => { root.replaceChildren(el("p", "empty", "This view needs a client that supports MCP Apps.")); });
</script>
</body>
</html>`;
}

export function registerProductCard(server: McpServer, origin: string) {
  registerAppResource(
    server,
    "Product card",
    PRODUCT_CARD_URI,
    { description: "Interactive product card: gallery, price, variant chips and links to the product page and style guide." },
    async () => ({
      contents: [
        {
          uri: PRODUCT_CARD_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: productCardHtml(origin),
          _meta: {
            ui: {
              // Scripts from this server (the MCP Apps client), product images from Shopify's CDN, the brand's display font.
              csp: { resourceDomains: [origin, "https://cdn.shopify.com", "https://fonts.googleapis.com", "https://fonts.gstatic.com"] },
              domain: await claudeAppDomain(`${origin}/mcp`),
              prefersBorder: false,
            },
          },
        },
      ],
    }),
  );
}

/** _meta for a tool whose result should render the product card. Includes the deprecated flat key for older hosts. */
export const PRODUCT_CARD_TOOL_META = { ui: { resourceUri: PRODUCT_CARD_URI }, "ui/resourceUri": PRODUCT_CARD_URI };
