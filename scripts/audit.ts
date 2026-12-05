/**
 * Deterministic quality audit of every brand on the live server. No LLM, no secrets: it reads through the
 * public MCP endpoint and the public pages, and creates one throwaway cart per product with the public
 * Storefront token the product page itself ships.
 *
 *   npm run audit                      # all brands in brands:index, writes evals/audit.md
 *   npm run audit -- --brands a,b      # only these brands
 *   npm run audit -- --out path.md     # write elsewhere
 *
 * Reuses the server's own lint and contrast code (src/brand/lint.ts, src/review/checks.ts), so the audit and
 * the tools can't disagree about what counts as a problem.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { lintCopy } from "../src/brand/lint";
import { contrastRatio, type Brand, type PdpConfig } from "../src/brand/schema";
import { paletteContrastWarnings } from "../src/review/checks";
import { DEFAULT_BASE, McpHttp } from "./lib/mcp";

const SECTIONS_MIN = 5;
const SECTIONS_MAX = 7;
const MIN_IMAGES = 5;
const ALLOWED_IMAGE_HOSTS = (base: string) => new Set([new URL(base).host, "cdn.shopify.com"]);

interface ClientVariant {
  id: string;
  title: string;
  available: boolean;
  options: Record<string, string>;
  image: string | null;
}
interface ClientProduct {
  handle: string;
  options: string[];
  images: string[];
  variants: ClientVariant[];
}
interface ShopConfig {
  shop: { domain: string; apiVersion: string; token: string };
}

export interface AuditRow {
  brand: string;
  brandName: string;
  product: string;
  pdpStatus: number;
  pdpMs: number;
  cart: { ok: boolean; detail: string };
  contrast: { ok: boolean; detail: string };
  copyWarnings: number;
  copyExamples: string[];
  sections: { count: number; saved: number; ok: boolean };
  images: { count: number; ok: boolean };
  variantImages: { applies: boolean; ok: boolean; detail: string };
  emDashes: number;
  foreignImageHosts: string[];
  weightKb: { html: number; images: number };
  problems: string[];
}

const jsonScript = <T>(html: string, id: string): T | null => {
  const m = new RegExp(`<script type="application/json" id="${id}">([\\s\\S]*?)</script>`).exec(html);
  return m ? (JSON.parse(m[1]) as T) : null;
};

/** Text a shopper can see: no scripts, styles or tags. Entities for dashes are kept so they can be counted. */
const visibleText = (html: string) =>
  html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ");

function imageUrls(html: string, base: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const src = /\ssrc="([^"]+)"/.exec(tag)?.[1];
    if (src) out.add(src);
    const srcset = /\ssrcset="([^"]+)"/.exec(tag)?.[1];
    for (const part of srcset?.split(",") ?? []) out.add(part.trim().split(/\s+/)[0]);
  }
  for (const m of html.matchAll(/<meta property="og:image" content="([^"]+)"/g)) out.add(m[1]);
  return [...out].map((u) => new URL(u.replace(/&amp;/g, "&"), base).toString());
}

async function bytesOf(url: string): Promise<number> {
  const res = await fetch(url);
  return res.ok ? (await res.arrayBuffer()).byteLength : 0;
}

async function createCart(config: ShopConfig, variantGid: string): Promise<{ ok: boolean; detail: string }> {
  const { domain, apiVersion, token } = config.shop;
  const res = await fetch(`https://${domain}/api/${apiVersion}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Storefront-Access-Token": token },
    body: JSON.stringify({
      query: `mutation($input: CartInput!) @inContext(country: IN, language: EN) {
        cartCreate(input: $input) { cart { id checkoutUrl } userErrors { message } } }`,
      variables: { input: { lines: [{ merchandiseId: variantGid, quantity: 1 }], buyerIdentity: { countryCode: "IN" } } },
    }),
  });
  if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
  const body = (await res.json()) as {
    data?: { cartCreate: { cart: { checkoutUrl: string } | null; userErrors: { message: string }[] } };
    errors?: { message: string }[];
  };
  const errs = [...(body.errors ?? []), ...(body.data?.cartCreate.userErrors ?? [])].map((e) => e.message);
  const url = body.data?.cartCreate.cart?.checkoutUrl;
  return url ? { ok: true, detail: new URL(url).host } : { ok: false, detail: errs.join("; ") || "no checkoutUrl" };
}

export function variantImageCheck(p: ClientProduct): AuditRow["variantImages"] {
  const colour = p.options.find((o) => /^colou?r$/i.test(o));
  if (!colour) return { applies: false, ok: true, detail: "no colour option" };
  const byValue = new Map<string, Set<string>>();
  for (const v of p.variants) {
    const value = v.options[colour];
    if (!byValue.has(value)) byValue.set(value, new Set());
    if (v.image) byValue.get(value)!.add(v.image.split("?")[0]);
  }
  const missing = [...byValue].filter(([, imgs]) => imgs.size === 0).map(([v]) => v);
  const distinct = new Set([...byValue.values()].flatMap((s) => [...s])).size;
  if (missing.length) return { applies: true, ok: false, detail: `no image for ${missing.join(", ")}` };
  if (distinct < byValue.size) return { applies: true, ok: false, detail: "colours share an image" };
  return { applies: true, ok: true, detail: `${byValue.size} colours, ${distinct} images` };
}

async function auditProduct(mcp: McpHttp, base: string, brand: Brand, handle: string): Promise<AuditRow> {
  const problems: string[] = [];
  const pdpUrl = `${base}/b/${brand.id}/p/${handle}`;
  const t0 = Date.now();
  const res = await fetch(pdpUrl);
  const html = await res.text();
  const pdpMs = Date.now() - t0;
  if (res.status !== 200) problems.push(`PDP returned ${res.status}`);

  const client = jsonScript<ClientProduct>(html, "bf-product");
  const config = jsonScript<ShopConfig>(html, "bf-config");
  const variant = client?.variants.find((v) => v.available) ?? client?.variants[0];
  const cart = client && config && variant ? await createCart(config, variant.id) : { ok: false, detail: "no product data on page" };
  if (!cart.ok) problems.push(`cart: ${cart.detail}`);

  const weak = paletteContrastWarnings(brand.palette);
  const enforced = [contrastRatio(brand.palette.text, brand.palette.bg), contrastRatio(brand.palette.onPrimary, brand.palette.primary)];
  const contrastOk = enforced.every((r) => r >= 4.5) && weak.length === 0;
  const contrast = { ok: contrastOk, detail: contrastOk ? "all text pairs >= 4.5:1" : weak.map((w) => `${w.pair} ${w.ratio}:1`).join("; ") };
  if (!contrastOk) problems.push(`contrast: ${contrast.detail}`);

  const pdp = await mcp.tool<{ found: boolean; subtitle: string | null; sections: PdpConfig["sections"] }>("get_pdp", {
    brand_id: brand.id,
    product_handle: handle,
  });
  const product = await mcp.tool<{ title: string; product_type: string; description_html: string; options: unknown }>("get_product", { handle });
  const copy = [
    ...lintCopy(brand).map((w) => ({ ...w, where: `brand.${w.where}` })),
    ...(pdp.found ? lintCopy({ subtitle: pdp.subtitle, sections: pdp.sections }).map((w) => ({ ...w, where: `page.${w.where}` })) : []),
    ...lintCopy({ title: product.title, product_type: product.product_type, description_html: product.description_html }).map((w) => ({
      ...w,
      where: `product.${w.where}`,
    })),
  ];
  if (copy.length) problems.push(`${copy.length} copy warning(s)`);

  // Count what the shopper sees: a saved "related" section renders nothing when the brand has one product.
  const sectionCount = (html.match(/<section class="sec-/g) ?? []).length;
  const saved = pdp.found ? pdp.sections.length : 0;
  const sections = { count: sectionCount, saved, ok: sectionCount >= SECTIONS_MIN && sectionCount <= SECTIONS_MAX };
  if (!sections.ok) problems.push(`${sectionCount} sections on the page (want ${SECTIONS_MIN} to ${SECTIONS_MAX})`);

  const imageCount = client?.images.length ?? 0;
  const images = { count: imageCount, ok: imageCount >= MIN_IMAGES };
  if (!images.ok) problems.push(`${imageCount} product images (want ${MIN_IMAGES}+)`);

  const variantImages = client ? variantImageCheck(client) : { applies: false, ok: false, detail: "no product data" };
  if (!variantImages.ok) problems.push(`variant images: ${variantImages.detail}`);

  const emDashes = (visibleText(html).match(/—|&mdash;|&#8212;/g) ?? []).length;
  if (emDashes) problems.push(`${emDashes} em dash(es) on the page`);

  const urls = imageUrls(html, base);
  const allowed = ALLOWED_IMAGE_HOSTS(base);
  const foreignImageHosts = [...new Set(urls.map((u) => new URL(u).host).filter((h) => !allowed.has(h)))];
  if (foreignImageHosts.length) problems.push(`images from ${foreignImageHosts.join(", ")}`);

  // Page weight: the HTML plus, for each image, its smallest srcset candidate (or src): about what a phone loads.
  const smallest = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => {
    const tag = m[0];
    const srcset = /\ssrcset="([^"]+)"/.exec(tag)?.[1];
    const candidates = (srcset?.split(",") ?? [])
      .map((part) => part.trim().split(/\s+/))
      .map(([url, w]) => ({ url, w: Number.parseInt(w ?? "", 10) || Infinity }))
      .sort((a, b) => a.w - b.w);
    const url = candidates[0]?.url ?? /\ssrc="([^"]+)"/.exec(tag)?.[1];
    return url ? new URL(url.replace(/&amp;/g, "&"), base).toString() : null;
  });
  const imageBytes = (await Promise.all([...new Set(smallest.filter((u): u is string => !!u))].map(bytesOf))).reduce((a, b) => a + b, 0);

  return {
    brand: brand.id,
    brandName: brand.name,
    product: handle,
    pdpStatus: res.status,
    pdpMs,
    cart,
    contrast,
    copyWarnings: copy.length,
    copyExamples: copy.slice(0, 3).map((w) => `${w.where}: ${w.found}`),
    sections,
    images,
    variantImages,
    emDashes,
    foreignImageHosts,
    weightKb: { html: Math.round(Buffer.byteLength(html) / 1024), images: Math.round(imageBytes / 1024) },
    problems,
  };
}

export async function runAudit(opts: { base?: string; brands?: string[] } = {}): Promise<AuditRow[]> {
  const base = opts.base ?? DEFAULT_BASE;
  const mcp = new McpHttp(base);
  const listed = (await mcp.tool<{ brands: { id: string }[] }>("list_brands")).brands.map((b) => b.id);
  const ids = opts.brands?.length ? listed.filter((id) => opts.brands!.includes(id)) : listed;
  const rows: AuditRow[] = [];
  for (const id of ids) {
    const { brand } = await mcp.tool<{ brand: Brand }>("get_brand", { brand_id: id });
    const shopHtml = await (await fetch(`${base}/b/${id}`)).text();
    const handles = [...new Set([...shopHtml.matchAll(new RegExp(`/b/${id}/p/([a-z0-9][a-z0-9-]*)`, "g"))].map((m) => m[1]))];
    if (!handles.length) {
      rows.push({
        brand: id, brandName: brand.name, product: "(none)", pdpStatus: 0, pdpMs: 0,
        cart: { ok: false, detail: "no products" }, contrast: { ok: true, detail: "" }, copyWarnings: 0, copyExamples: [],
        sections: { count: 0, saved: 0, ok: false }, images: { count: 0, ok: false }, variantImages: { applies: false, ok: true, detail: "" },
        emDashes: 0, foreignImageHosts: [], weightKb: { html: 0, images: 0 }, problems: ["brand has no products on the storefront"],
      });
      continue;
    }
    for (const handle of handles) rows.push(await auditProduct(mcp, base, brand, handle));
  }
  return rows;
}

const mark = (ok: boolean) => (ok ? "✓" : "✗");

export function auditMarkdown(rows: AuditRow[], base: string, when = new Date()): string {
  const passing = rows.filter((r) => !r.problems.length).length;
  const lines = [
    `# Audit`,
    "",
    `Run ${when.toISOString().replace("T", " ").slice(0, 16)} UTC against ${base}. ${passing} of ${rows.length} product pages pass every check.`,
    "",
    "| Brand | Product | PDP | Cart | Contrast | Copy warnings | Sections | Images | Variant images | Em dashes | Other image hosts | Weight (HTML + images) |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...rows.map((r) =>
      [
        r.brandName,
        r.product,
        `${r.pdpStatus === 200 ? "✓" : "✗"} ${r.pdpStatus} (${r.pdpMs} ms)`,
        `${mark(r.cart.ok)}`,
        mark(r.contrast.ok),
        `${mark(r.copyWarnings === 0)} ${r.copyWarnings}`,
        `${mark(r.sections.ok)} ${r.sections.count}${r.sections.saved !== r.sections.count ? ` (${r.sections.saved} saved)` : ""}`,
        `${mark(r.images.ok)} ${r.images.count}`,
        r.variantImages.applies ? `${mark(r.variantImages.ok)} ${r.variantImages.detail}` : "n/a",
        `${mark(r.emDashes === 0)} ${r.emDashes}`,
        r.foreignImageHosts.length ? `✗ ${r.foreignImageHosts.join(", ")}` : "✓ none",
        `${r.weightKb.html} KB + ${r.weightKb.images} KB`,
      ].join(" | ").replace(/^/, "| ").replace(/$/, " |"),
    ),
    "",
    "Checks: the page returns 200; a Storefront API cart with the first available variant returns a checkoutUrl; every text colour pair in the palette is at least 4.5:1; the copy lint finds nothing in the brand, page or product; 5 to 7 content sections; at least 5 product images; each colour has its own image when there is a Colour option; no em dashes in the visible page; images only from this server and cdn.shopify.com. Sections are counted as rendered (a saved related-products section shows nothing when the brand has one product). Weight is the HTML plus the smallest size of each image, about what a phone loads.",
  ];
  const failing = rows.filter((r) => r.problems.length);
  if (failing.length) {
    lines.push("", "## Problems", "");
    for (const r of failing) lines.push(`- **${r.brandName} / ${r.product}:** ${r.problems.join("; ")}${r.copyExamples.length ? ` (e.g. ${r.copyExamples.join(", ")})` : ""}`);
  }
  return `${lines.join("\n")}\n`;
}

const isMain = process.argv[1] && /audit\.ts$/.test(process.argv[1]);
if (isMain) {
  const arg = (name: string) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > -1 ? process.argv[i + 1] : undefined;
  };
  const base = arg("base") ?? DEFAULT_BASE;
  const out = arg("out") ?? "evals/audit.md";
  const brands = arg("brands")?.split(",").map((s) => s.trim()).filter(Boolean);
  const rows = await runAudit({ base, brands });
  const md = auditMarkdown(rows, base);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, md);
  console.log(md);
  console.log(`Wrote ${out}`);
}
