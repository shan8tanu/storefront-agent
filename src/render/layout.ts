import type { Brand } from "../brand/schema";
import { sanitizeSvg } from "../brand/svg";
import type { Env } from "../env";
import { shopDomain } from "../shopify/admin";
import { CART_JS_PATH } from "./assets";
import { esc, scriptJson } from "./html";
import { icons } from "./icons";
import { googleFontsHrefs, themeCssVars } from "./theme";

export const spinner = `<span class="spinner" aria-hidden="true"></span>`;

const BASE_CSS = `
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-padding-top:80px}
body{margin:0;background:var(--bg);color:var(--text);font-family:var(--font-body);font-weight:var(--body-weight);font-size:1rem;line-height:1.55;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
body.drawer-open{overflow:hidden}
img{max-width:100%;display:block}
a{color:inherit}
button,input{font:inherit;color:inherit}
:focus-visible{outline:3px solid var(--primary);outline-offset:3px}
.container{width:min(100% - 2.5rem,1200px);margin-inline:auto}
.display{font-family:var(--font-display);font-weight:var(--display-weight);text-transform:var(--display-case);letter-spacing:var(--display-tracking);line-height:var(--display-leading)}
.visually-hidden{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.emoji{font-size:1.15em;line-height:1}

.announcement{background:var(--text);color:var(--bg);text-align:center;font-size:.8125rem;font-weight:500;letter-spacing:.06em;text-transform:uppercase;padding:.6rem 1rem}
.site-header{position:sticky;top:0;z-index:30;background:color-mix(in srgb,var(--bg) 90%,transparent);backdrop-filter:saturate(1.4) blur(12px);-webkit-backdrop-filter:saturate(1.4) blur(12px);border-bottom:var(--border-w) solid var(--border)}
.header-inner{display:flex;align-items:center;gap:1.5rem;height:64px}
.wordmark{font-family:var(--font-display);font-weight:var(--display-weight);text-transform:var(--display-case);letter-spacing:var(--display-tracking);font-size:1.65rem;line-height:1;text-decoration:none;white-space:nowrap}
.logo-svg{display:inline-flex;align-items:center;height:32px;color:var(--text)}
.logo-svg svg{height:100%;width:auto;max-width:200px}
.nav{display:none;gap:1.75rem;margin-right:auto}
.nav a{text-decoration:none;font-weight:500;font-size:.95rem}
.nav a:hover{text-decoration:underline;text-underline-offset:4px}
.header-actions{margin-left:auto}
@media (min-width:900px){.nav{display:flex}.header-actions{margin-left:0}}
.cart-btn{display:inline-flex;align-items:center;gap:.5rem;background:transparent;border:var(--border-w) solid var(--text);border-radius:var(--radius-btn);padding:.45rem .55rem .45rem .85rem;cursor:pointer;font-weight:700;font-size:.9rem}
.cart-btn:hover{background:var(--text);color:var(--bg)}
.cart-count{min-width:1.5rem;height:1.5rem;padding:0 .4rem;border-radius:999px;background:var(--primary);color:var(--on-primary);font-size:.75rem;line-height:1.5rem;text-align:center}

.btn{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:.6rem;min-height:3.25rem;padding:.85rem 1.75rem;border-radius:var(--radius-btn);border:var(--btn-border-w) solid var(--text);background:transparent;font-weight:700;font-size:1rem;letter-spacing:.02em;line-height:1.2;cursor:pointer;text-decoration:none;transition:transform .15s ease,box-shadow .15s ease,background-color .15s ease,color .15s ease}
.btn-primary{background:var(--btn-bg);border-color:var(--btn-border);color:var(--btn-fg);box-shadow:var(--btn-shadow)}
.btn-primary:hover{background:var(--btn-hover-bg);color:var(--btn-hover-fg);transform:translateY(var(--btn-lift));box-shadow:var(--btn-shadow-hover)}
.btn-primary:active{transform:translateY(var(--btn-press));box-shadow:var(--btn-shadow-active)}
.btn-secondary{color:var(--text);border-color:var(--btn2-border);text-decoration:var(--btn2-decoration);text-underline-offset:5px}
.btn-secondary:hover{background:var(--text);color:var(--bg);text-decoration:none}
.btn:disabled{cursor:not-allowed;opacity:.5;transform:none;box-shadow:none}
.btn.is-loading{opacity:1}
.btn.is-loading .btn-label{visibility:hidden}
.btn-block{width:100%}
.spinner{display:none;position:absolute;inset:0;margin:auto;width:1.25rem;height:1.25rem;border:2.5px solid currentColor;border-right-color:transparent;border-radius:50%;animation:spin .7s linear infinite}
.is-loading>.spinner{display:block}
@keyframes spin{to{transform:rotate(360deg)}}
.form-error{color:var(--sale);font-size:.9rem;font-weight:500;margin:.75rem 0 0}
.form-error[hidden]{display:none}

.stepper{display:inline-flex;align-items:center;border:var(--border-w) solid var(--text);border-radius:var(--radius-btn);background:var(--surface);height:2.25rem}
.stepper button{width:2.25rem;height:100%;display:grid;place-items:center;background:none;border:0;border-radius:var(--radius-btn);cursor:pointer}
.stepper button:hover:not(:disabled){background:color-mix(in srgb,var(--text) 8%,transparent)}
.stepper button:disabled{opacity:.35;cursor:not-allowed}
.stepper .qty{min-width:2rem;text-align:center;font-weight:700;font-variant-numeric:tabular-nums}

.chip{min-height:2.75rem;padding:.55rem 1.2rem;border-radius:var(--radius-btn);border:var(--border-w) solid var(--border);background:var(--surface);font-weight:500;cursor:pointer;transition:border-color .15s,background-color .15s,color .15s}
.chip:hover:not(:disabled){border-color:var(--text)}
.chip[aria-pressed="true"]{background:var(--text);border-color:var(--text);color:var(--bg)}
.chip:disabled{cursor:not-allowed;color:var(--muted);text-decoration:line-through;opacity:.6}
.badge{display:inline-block;padding:.3rem .75rem;border-radius:999px;background:var(--accent);color:var(--text);font-size:.8rem;font-weight:700;letter-spacing:.05em;transform:rotate(-2deg)}

.site-footer{margin-top:5rem;background:var(--text);color:var(--bg);padding:3.5rem 0 2.5rem}
.site-footer .wordmark{font-size:clamp(2.5rem,10vw,5rem);display:block;margin-bottom:.75rem}
.footer-tagline{margin:0 0 2rem;opacity:.8;max-width:36rem}
.footer-meta{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.75rem;font-size:.875rem;opacity:.75;border-top:1px solid color-mix(in srgb,var(--bg) 25%,transparent);padding-top:1.25rem}

.cart-root[hidden]{display:none}
.drawer-overlay{position:fixed;inset:0;z-index:50;background:rgb(20 10 5 / .45);opacity:0;transition:opacity .25s ease}
.drawer{position:fixed;top:0;right:0;z-index:51;height:100vh;height:100dvh;width:min(100%,420px);display:flex;flex-direction:column;background:var(--bg);box-shadow:-16px 0 48px rgb(0 0 0 / .18);transform:translateX(100%);transition:transform .32s cubic-bezier(.2,.8,.2,1);outline:none}
.cart-root.is-open .drawer-overlay{opacity:1}
.cart-root.is-open .drawer{transform:none}
.drawer-head{display:flex;align-items:center;justify-content:space-between;padding:1rem 1.25rem;border-bottom:var(--border-w) solid var(--border)}
.drawer-head h2{margin:0;font-size:1.75rem}
.icon-btn{display:grid;place-items:center;width:2.5rem;height:2.5rem;border:0;border-radius:999px;background:transparent;cursor:pointer}
.icon-btn:hover{background:color-mix(in srgb,var(--text) 8%,transparent)}
.drawer-body{flex:1;overflow-y:auto;padding:0 1.25rem}
.drawer-empty{text-align:center;padding:3.5rem 1rem}
.drawer-empty p{margin:0 0 1.25rem;color:var(--muted)}
.drawer-empty .display{font-size:2rem;color:var(--text);margin-bottom:.5rem}
.cart-lines{list-style:none;margin:0;padding:0}
.cart-line{display:grid;grid-template-columns:72px 1fr auto;gap:.9rem;padding:1.1rem 0;border-bottom:var(--border-w) solid var(--border);transition:opacity .15s}
.cart-line.is-busy{opacity:.45;pointer-events:none}
.cart-line img{width:72px;height:72px;object-fit:cover;border-radius:min(12px,var(--radius-card));background:var(--surface);border:var(--border-w) solid var(--border)}
.line-title{margin:0;font-weight:700;line-height:1.25}
.line-variant{margin:.15rem 0 .6rem;color:var(--muted);font-size:.875rem}
.line-end{display:flex;flex-direction:column;align-items:flex-end;justify-content:space-between}
.line-price{font-weight:700;font-variant-numeric:tabular-nums}
.line-remove{background:none;border:0;padding:.25rem 0;color:var(--muted);font-size:.8125rem;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.line-remove:hover{color:var(--text)}
.drawer-foot{padding:1.1rem 1.25rem calc(1.1rem + env(safe-area-inset-bottom));border-top:var(--border-w) solid var(--border);background:var(--surface)}
.subtotal{display:flex;justify-content:space-between;align-items:baseline;font-size:1.1rem}
.subtotal strong{font-size:1.35rem}
.fine{color:var(--muted);font-size:.8125rem;margin:.2rem 0 1rem}

.not-found{text-align:center;padding:5rem 0 2rem}
.not-found h1{font-size:calc(clamp(3rem,14vw,7rem) * var(--scale));margin:0 0 1rem}
.not-found p{color:var(--muted);font-size:1.1rem;margin:0 auto 2rem;max-width:32rem}
.product-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:1.25rem;margin-top:2rem;text-align:left}
.product-card{text-decoration:none;display:block}
.product-card img,.product-card .ph{width:100%;aspect-ratio:1;object-fit:cover;border-radius:var(--radius-card);background:var(--surface);border:var(--border-w) solid var(--border)}
.product-card .pc-title{display:block;font-weight:700;margin-top:.7rem;line-height:1.3}
.product-card .pc-price{display:flex;gap:.5rem;align-items:baseline;margin-top:.2rem;font-variant-numeric:tabular-nums}
.product-card .pc-price s{color:var(--muted);font-size:.875rem}
.product-card:hover .pc-title{text-decoration:underline;text-underline-offset:3px}

@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition-duration:.01ms!important;animation-duration:.01ms!important;scroll-behavior:auto!important}}
`;

export interface LayoutOptions {
  env: Env;
  brand: Brand;
  title: string;
  description?: string;
  image?: string;
  body: string;
  /** Extra page-level CSS and markup appended to <head> / end of <body>. */
  css?: string;
  tail?: string;
}

export const brandPath = (brand: Brand) => `/b/${encodeURIComponent(brand.id)}`;

export function logoHtml(brand: Brand): string {
  const svg = brand.logo.svg ? sanitizeSvg(brand.logo.svg).svg : null;
  return svg
    ? `<span class="logo-svg" role="img" aria-label="${esc(brand.name)}">${svg}</span>`
    : esc(brand.logo.wordmark);
}

function header(brand: Brand): string {
  const home = brandPath(brand);
  return `
<header class="site-header">
  <div class="container header-inner">
    <a class="wordmark" href="${esc(home)}" aria-label="${esc(brand.name)} home">${logoHtml(brand)}</a>
    <nav class="nav" aria-label="Main">
      <a href="${esc(home)}">Shop</a>
    </nav>
    <div class="header-actions">
      <button type="button" class="cart-btn" data-cart-open aria-haspopup="dialog" aria-controls="cart-drawer" aria-expanded="false" aria-label="Cart, 0 items">
        ${icons.bag}<span class="cart-count" data-cart-count aria-hidden="true">0</span>
      </button>
    </div>
  </div>
</header>`;
}

function footer(brand: Brand): string {
  return `
<footer class="site-footer">
  <div class="container">
    <span class="wordmark" aria-hidden="true">${esc(brand.logo.wordmark)}</span>
    <p class="footer-tagline">${esc(brand.tagline)}</p>
    <div class="footer-meta">
      <span>&copy; ${new Date().getFullYear()} ${esc(brand.name)}. Prices in INR.</span>
      <span>Secure checkout by Shopify</span>
    </div>
  </div>
</footer>`;
}

const cartDrawer = `
<div class="cart-root" data-cart-root hidden>
  <div class="drawer-overlay" data-cart-close></div>
  <div class="drawer" id="cart-drawer" role="dialog" aria-modal="true" aria-labelledby="cart-title" tabindex="-1">
    <div class="drawer-head">
      <h2 id="cart-title" class="display">Your cart</h2>
      <button type="button" class="icon-btn" data-cart-close aria-label="Close cart">${icons.close}</button>
    </div>
    <div class="drawer-body">
      <div class="drawer-empty" data-cart-empty>
        <div class="display">Nothing here yet</div>
        <p>Your cart is empty.</p>
        <button type="button" class="btn btn-secondary" data-cart-close>Keep shopping</button>
      </div>
      <ul class="cart-lines" data-cart-lines></ul>
    </div>
    <div class="drawer-foot">
      <div class="subtotal"><span>Subtotal</span><strong data-cart-subtotal>&mdash;</strong></div>
      <p class="fine">Shipping and taxes calculated at checkout.</p>
      <button type="button" class="btn btn-primary btn-block" data-checkout disabled><span class="btn-label">Checkout</span>${spinner}</button>
      <p class="form-error" role="alert" data-cart-error hidden></p>
    </div>
  </div>
</div>`;

export function renderLayout(o: LayoutOptions): string {
  const { env, brand } = o;
  const config = {
    brand: brand.id,
    shop: { domain: shopDomain(env), apiVersion: env.SHOPIFY_API_VERSION, token: env.SHOPIFY_STOREFRONT_TOKEN },
  };
  const fonts = googleFontsHrefs(brand)
    .map((href) => `<link rel="stylesheet" href="${esc(href)}">`)
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(o.title)}</title>
${o.description ? `<meta name="description" content="${esc(o.description)}">` : ""}
<meta name="theme-color" content="${esc(brand.palette.bg)}">
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:site_name" content="${esc(brand.name)}">
${o.description ? `<meta property="og:description" content="${esc(o.description)}">` : ""}
${o.image ? `<meta property="og:image" content="${esc(o.image)}">` : ""}
<link rel="icon" type="image/svg+xml" href="${esc(brandPath(brand))}/favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preconnect" href="https://cdn.shopify.com" crossorigin>
${fonts}
<style>${themeCssVars(brand)}${BASE_CSS}${o.css ?? ""}</style>
</head>
<body>
<div data-page>
${brand.announcement ? `<div class="announcement">${esc(brand.announcement)}</div>` : ""}
${header(brand)}
<main id="main">${o.body}</main>
${footer(brand)}
</div>
${cartDrawer}
<div class="visually-hidden" aria-live="polite" data-live></div>
<script type="application/json" id="bf-config">${scriptJson(config)}</script>
${o.tail ?? ""}
<script src="${CART_JS_PATH}" defer></script>
</body>
</html>`;
}

export function renderNotFound(
  env: Env,
  brand: Brand,
  message: string,
  more: { href: string; title: string; image?: string }[] = [],
): string {
  const items = more
    .map(
      (m) =>
        `<a class="product-card" href="${esc(m.href)}">${
          m.image ? `<img src="${esc(m.image)}" alt="" loading="lazy" width="320" height="320">` : `<span class="ph"></span>`
        }<span class="pc-title">${esc(m.title)}</span></a>`,
    )
    .join("");
  return renderLayout({
    env,
    brand,
    title: `Not found | ${brand.name}`,
    body: `
<section class="container not-found">
  <h1 class="display">Not on the shelf</h1>
  <p>${esc(message)}</p>
  ${more.length ? `<h2 class="display">Try these instead</h2><div class="product-grid">${items}</div>` : ""}
</section>`,
  });
}

/** Unbranded page for unknown brands and errors before a brand is known. */
export function renderNeutralPage(title: string, message: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f5f4;color:#1c1917;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:30rem;padding:2rem;text-align:center}
h1{font-size:2rem;line-height:1.2;margin:0 0 .75rem}
p{color:#57534e;margin:0}
</style>
</head>
<body><main><h1>${esc(title)}</h1><p>${esc(message)}</p></main></body>
</html>`;
}
