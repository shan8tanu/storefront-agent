import type { Brand } from "../brand/schema";
import { sanitizeSvg } from "../brand/svg";
import type { Env } from "../env";
import { esc } from "../render/html";
import { googleFontsHrefs } from "../render/theme";
import { publicImageUrl } from "./store";

/**
 * The brand's logo as a PNG in R2, for use as an image-model reference so packaging shows the real logo.
 * Rendered once per logo version with a Browser Run screenshot (Quick Action, no session to manage) and
 * cached under a hash of everything that affects its look.
 *
 * Rendered on white, not transparent: reference images are converted to JPEG before they reach the image
 * model, and JPEG has no alpha, so a transparent background would turn black and read as part of the logo.
 */

const PREFIX = "images/";

async function shortHash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function logoPageHtml(brand: Brand): string {
  const svg = brand.logo.svg ? sanitizeSvg(brand.logo.svg).svg : null;
  const d = brand.typography.display;
  const fonts = googleFontsHrefs(brand)
    .map((href) => `<link rel="stylesheet" href="${esc(href)}">`)
    .join("");
  const mark = svg
    ? `<div class="svg">${svg}</div>`
    : `<div class="word" style="font-family:'${esc(d.family)}',sans-serif;font-weight:${d.weight};${
        d.case === "upper" ? "text-transform:uppercase;" : ""
      }letter-spacing:${d.tracking}em;color:${esc(brand.palette.text)}">${esc(brand.logo.wordmark)}</div>`;
  return `<!doctype html><html><head><meta charset="utf-8">${fonts}<style>
html,body{margin:0;background:#fff}
#logo{display:inline-block;padding:64px;background:#fff}
.svg svg{display:block;width:720px;height:auto;max-height:420px}
.word{font-size:140px;line-height:1;white-space:nowrap}
</style></head><body><div id="logo">${mark}</div>
<script>
// Load the display font before the capture (SVG text and the wordmark both use it), then flag the page ready.
// Without this the screenshot can be taken while the browser still shows a fallback font.
Promise.all([document.fonts.load(${JSON.stringify(`${d.weight} 140px "${d.family}"`)}), document.fonts.ready])
  .catch(() => {})
  .then(() => document.documentElement.setAttribute("data-fonts", "ready"));
</script></body></html>`;
}

/** Returns the public /img/ URL of the brand's logo PNG, rendering and storing it on first use. */
export async function logoReferenceUrl(env: Env, brand: Brand): Promise<string> {
  const html = logoPageHtml(brand);
  const key = `${PREFIX}${brand.id}/logo-${await shortHash(html)}.png`;
  if (!(await env.IMAGES.head(key))) {
    const res = await env.BROWSER.quickAction("screenshot", {
      html,
      selector: "#logo",
      viewport: { width: 1200, height: 800, deviceScaleFactor: 1 },
      gotoOptions: { waitUntil: "networkidle0", timeout: 20_000 },
      waitForSelector: { selector: "html[data-fonts=ready]", timeout: 15_000 },
      screenshotOptions: { type: "png" },
    });
    if (!res.ok) {
      throw new Error(`Couldn't render the logo for a reference image (Browser Run HTTP ${res.status}): ${(await res.text()).slice(0, 200)}`);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    await env.IMAGES.put(key, bytes, {
      httpMetadata: { contentType: "image/png" },
      customMetadata: { kind: "logo", aspect: "logo", subject: `${brand.name} logo`, createdAt: new Date().toISOString() },
    });
  }
  return publicImageUrl(env, key);
}
