import { esc, shopifyImage } from "./html";

/**
 * Landing page at /. Deliberately plain: system fonts, black on white, one accent colour, 1px borders.
 * Brand colours appear only inside each brand's own product image, never in the page chrome.
 * The only script is a few lines inline for the Copy buttons.
 */

export interface HomeBrand {
  id: string;
  name: string;
  category: string;
  product?: { handle: string; title: string; image?: string };
}

export interface HomeInput {
  mcpUrl: string;
  brands: HomeBrand[];
  repoUrl?: string;
}

export const EXAMPLE_PROMPTS: { mode: "Autopilot" | "Guided"; text: string }[] = [
  { mode: "Autopilot", text: "Just build me a premium tea brand for India, surprise me. One hero product I can buy." },
  {
    mode: "Autopilot",
    text: "Create a brand of protein bars for runners in Bengaluru, end to end. Pick everything yourself and send me the links when it's done.",
  },
  { mode: "Guided", text: "Help me create a skincare brand for men in their 20s. I have some ideas about the look." },
  {
    mode: "Guided",
    text: "Let's make a handmade candle brand together. Show me the options before you pick a name or prices.",
  },
];

/** Built-with items; an item can link one phrase (rendered escaped, link text and URL fixed here). */
const BUILT_WITH: { text: string; link?: { phrase: string; href: string } }[] = [
  { text: "An MCP server on Cloudflare Workers, with brands in KV and generated images in R2." },
  { text: "Shopify Admin API to create the products, and the Storefront API for the cart." },
  { text: "Shopify-hosted checkout." },
  {
    text: "Image generation with FLUX.2 [klein] 9B on Workers AI.",
    link: { phrase: "FLUX.2 [klein] 9B", href: "https://developers.cloudflare.com/workers-ai/models/flux-2-klein-9b/" },
  },
  { text: "Safety: sanitised HTML, https-only URLs, locked showcase brands and daily image limits." },
];

function builtWithItem({ text, link }: (typeof BUILT_WITH)[number]): string {
  if (!link || !text.includes(link.phrase)) return esc(text);
  const [before, after] = [text.slice(0, text.indexOf(link.phrase)), text.slice(text.indexOf(link.phrase) + link.phrase.length)];
  return `${esc(before)}<a href="${esc(link.href)}">${esc(link.phrase)}</a>${esc(after)}`;
}

const CSS = `
*{box-sizing:border-box}
body{margin:0;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#111;background:#fff}
main{max-width:64rem;margin:0 auto;padding:3rem 1.25rem 4rem}
h1{font-size:1.25rem;font-weight:600;margin:0 0 .5rem}
h2{font-size:1rem;font-weight:600;margin:3rem 0 1rem}
p{margin:0 0 1rem;max-width:40rem}
a{color:#1d4ed8}
a:focus-visible,button:focus-visible{outline:2px solid #1d4ed8;outline-offset:2px}
.copy-row{display:flex;gap:.5rem;align-items:stretch;max-width:40rem}
.mono{flex:1;min-width:0;font:14px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;padding:.6rem .75rem;border:1px solid #d4d4d4;background:#fafafa;overflow-wrap:anywhere}
button.copy{font:inherit;font-size:.875rem;padding:.4rem .8rem;border:1px solid #d4d4d4;background:#fff;color:#111;cursor:pointer;white-space:nowrap}
button.copy:hover{border-color:#111}
.hint{font-size:.875rem;color:#555;margin-top:.5rem}
.grid{display:grid;gap:1rem;grid-template-columns:repeat(auto-fill,minmax(14rem,1fr));list-style:none;padding:0;margin:0}
.card{border:1px solid #e5e5e5}
.card img,.card .noimg{display:block;width:100%;height:auto;aspect-ratio:1/1;object-fit:cover;background:#f5f5f5}
.card-body{padding:.75rem .9rem 1rem}
.card-name{font-weight:600;margin:0}
.card-cat{font-size:.875rem;color:#555;margin:0 0 .6rem}
.card-links{display:flex;flex-wrap:wrap;gap:.35rem .9rem;font-size:.875rem;margin:0;padding:0;list-style:none}
.prompts{list-style:none;padding:0;margin:0;display:grid;gap:.75rem;max-width:44rem}
.prompts li{border:1px solid #e5e5e5;padding:.75rem .9rem;display:flex;gap:1rem;justify-content:space-between;align-items:flex-start}
.prompts .mode{display:block;font-size:.75rem;color:#555;text-transform:uppercase;letter-spacing:.06em;margin-bottom:.2rem}
.built{padding-left:1.1rem;max-width:44rem;margin:0}
.built li{margin-bottom:.35rem}
footer{margin-top:3rem;font-size:.875rem;color:#555}
`;

const SCRIPT = `
document.querySelectorAll("button.copy").forEach(function (b) {
  b.addEventListener("click", function () {
    var text = b.getAttribute("data-copy");
    var done = function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy"; }, 1500); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () {});
  });
});
`;

const copyButton = (text: string, label: string) =>
  `<button type="button" class="copy" data-copy="${esc(text)}" aria-label="${esc(label)}">Copy</button>`;

function brandCard(b: HomeBrand): string {
  const base = `/b/${encodeURIComponent(b.id)}`;
  const img = b.product?.image
    ? `<img src="${esc(shopifyImage(b.product.image, 480))}" srcset="${esc(shopifyImage(b.product.image, 480))} 480w, ${esc(shopifyImage(b.product.image, 800))} 800w" sizes="(min-width: 64rem) 15rem, (min-width: 30rem) 45vw, 90vw" alt="${esc(b.product.title)}" loading="lazy" width="480" height="480">`
    : `<div class="noimg" aria-hidden="true"></div>`;
  const links = [
    b.product ? `<li><a href="${base}/p/${encodeURIComponent(b.product.handle)}">Product page</a></li>` : "",
    `<li><a href="${base}/style">Style guide</a></li>`,
    `<li><a href="${base}">Shop</a></li>`,
  ].join("");
  return `<li class="card">${img}<div class="card-body"><p class="card-name">${esc(b.name)}</p><p class="card-cat">${esc(b.category)}</p><ul class="card-links">${links}</ul></div></li>`;
}

export function renderHome({ mcpUrl, brands, repoUrl }: HomeInput): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Storefront Agent</title>
<meta name="description" content="An MCP server that lets Claude design a brand and publish a Shopify product page you can buy from.">
<style>${CSS}</style>
</head>
<body>
<main>
  <h1>Storefront Agent</h1>
  <p>An MCP server that lets Claude design a brand and publish a Shopify product page you can buy from.</p>
  <div class="copy-row"><code class="mono" id="connector">${esc(mcpUrl)}</code>${copyButton(mcpUrl, "Copy connector URL")}</div>
  <p class="hint">In Claude, go to Customize &gt; Connectors &gt; Add &gt; Custom &gt; Web, paste this URL and leave authentication empty. Then start a new chat.</p>

  <h2>Brands</h2>
  ${brands.length ? `<ul class="grid">${brands.map(brandCard).join("")}</ul>` : "<p>No brands yet.</p>"}

  <h2>Example prompts</h2>
  <ul class="prompts">${EXAMPLE_PROMPTS.map(
    (p) => `<li><span><span class="mode">${p.mode}</span>${esc(p.text)}</span>${copyButton(p.text, `Copy prompt: ${p.text}`)}</li>`,
  ).join("")}</ul>

  <h2>Built with</h2>
  <ul class="built">${BUILT_WITH.map((x) => `<li>${builtWithItem(x)}</li>`).join("")}</ul>
  ${repoUrl ? `<p style="margin-top:1rem"><a href="${esc(repoUrl)}">Source code on GitHub</a></p>` : ""}

  <footer>Test checkout uses Shopify's test gateway: card number 1, any future expiry, any CVV.</footer>
</main>
<script>${SCRIPT}</script>
</body>
</html>`;
}
