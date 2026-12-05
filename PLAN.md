# Storefront Agent: build plan

An MCP server that lets Claude act as a brand-building agent: research a category, invent a brand and its design system, create real products in Shopify, and publish a working product page (PDP) with add to cart and checkout.

This file is the source of truth. Every Cursor prompt at the bottom says "read PLAN.md first".

---

## 1. How the pieces fit

```
 Reviewer types in Claude ──▶ Claude (the agent: plans, decides, writes copy)
                                   │  calls tools over MCP
                                   ▼
            ┌──────────── Cloudflare Worker (one deploy, one URL) ────────────┐
            │  /mcp            MCP server: the tools below                     │
            │  /b/:brand/p/:handle   server-rendered PDP (the brand's page)    │
            │  /b/:brand/style       brand style guide page                    │
            │  /img/:key             serves generated images from R2           │
            │                                                                  │
            │  KV  = brand schemas + page configs                              │
            │  R2  = generated images                                          │
            │  Workers AI = image generation (FLUX.2)                          │
            └──────────────────────────────────────────────────────────────────┘
                     │ Admin API (create products)        ▲ Storefront API (read products,
                     ▼                                    │ cart, checkoutUrl), from the browser
                       Shopify dev store (one store, each brand = a vendor)
                                   │
                                   ▼
                        Shopify-hosted checkout (test payments)
```

**Who does what**
- **Claude** is the agent. It reasons, does web search to find reference brands, writes copy, picks colours, and decides which tools to call. The server ships a playbook (an MCP prompt plus server instructions), so Claude follows a consistent process.
- **The Worker** does the work Claude can't do on its own: it fetches and analyses reference sites, stores the brand, generates images, talks to Shopify, and hosts the pages.
- **Shopify** owns products, prices, inventory, cart and checkout. We never build checkout ourselves.

---

## 2. Key decisions

| Decision | Choice | Why |
|---|---|---|
| Language | TypeScript | Native to Workers and Shopify tooling |
| Hosting | Cloudflare Workers | MCP server, pages, storage and image AI in one deploy |
| MCP library | MCP SDK v2: `McpServer` from `@modelcontextprotocol/server` (pinned 2.4.0) + Cloudflare `agents` (pinned 0.35.0) `createMcpHandler`, stateless Streamable HTTP, fresh server per request | Matches Cloudflare's current remote-mcp-authless template; `createMcpHandler` only accepts v2 servers. Do not add `@modelcontextprotocol/sdk` (v1). |
| Validation | `zod` | MCP tool schemas are zod schemas |
| Routing | `hono` | Small, Workers-native |
| Page rendering | Server-rendered HTML strings (template literals) + one small vanilla JS cart module | No build step, fast, easy to explain |
| Stores | One dev store; brand = `vendor` + a tag `brand:<slug>` | Stores can't be created via API |
| Images | Workers AI [`@cf/black-forest-labs/flux-2-klein-9b`](https://developers.cloudflare.com/workers-ai/models/flux-2-klein-9b/) by default, provider behind an interface; optional fal.ai [`fal-ai/flux-2-pro`](https://fal.ai/models/fal-ai/flux-2-pro) | No extra account; upgrade path if quality isn't enough |
| Auth on /mcp | None (anyone with the link) | Per the brief; acceptable for a demo store |
| Currency / market | INR, Indian D2C aesthetic by default (set in Shopify) | Matches the reference brands |

---

## 3. Setup checklist (you, about 45 minutes)

> **Status: done and verified.** Admin token exchange, Storefront product read, cartCreate, and a Bogus Gateway test order all work. Values are in `.dev.vars`.

### Shopify
1. Log in to the **Shopify Dev Dashboard** with your Partner account and create a **development store**. Name it something like `storefront-agent-demo`.
2. In the store admin, go to **Settings → General → Store currency** and set it to INR (optional, but it matches the Indian D2C look).
3. **Payments:** turn on the **Bogus Gateway** (test gateway). At checkout, card number `1` means success.
4. **Store password:** dev stores are password-protected, and that can send checkout to the password page. Development stores can't remove the password ("password cannot be blank"), so the cart code always appends `channel=headless-storefronts` to the checkoutUrl. Fallback if checkout still asks: enter the store password once on that page (it's set in Online Store → Preferences) and share it with the reviewer. Our PDPs live on workers.dev, so the password never affects them.
5. **Headless channel:** install the **Headless** sales channel from the Shopify App Store, then create a storefront. Copy the **public access token** and enable Storefront API permissions for products, collections, and cart/checkout. → `SHOPIFY_STOREFRONT_TOKEN`
6. **Admin API app:** legacy "Develop apps" custom apps can no longer be created in the store admin. Instead:
   - In the Dev Dashboard, create an app. Use `https://shopify.dev/apps/default-app-home` as the app URL.
   - Add Admin API scopes `read_products, write_products, read_publications, write_publications, write_files`.
   - Release a version and install it on the dev store.
   - Copy the **Client ID** and **Client Secret**. The server exchanges them for a token using the **client credentials grant**: POST to `https://{shop}.myshopify.com/admin/oauth/access_token` with `grant_type=client_credentials`. Tokens expire after about 24h, so the server caches the token in KV and refreshes it. → `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET`
   - If you get `shop_not_permitted`, the app and the store are in different organisations. Create both from the same Dev Dashboard org.
7. Note the store domain `xxx.myshopify.com`. → `SHOPIFY_STORE_DOMAIN`

### Cloudflare
1. `npm i -g wrangler` (or use npx), then `wrangler login`.
2. Create the storage (Cursor phase 1 will do this):
   - KV namespace: `wrangler kv namespace create BRANDS`
   - R2 bucket: `wrangler r2 bucket create brandforge-images` (enable R2 in the dashboard first; it may ask for billing details even on the free tier)
   - Workers AI: just a binding in `wrangler.jsonc`, nothing to create
3. Workers AI has a small free daily allowance. If image generation starts failing on quota, the Workers Paid plan (about $5/month) removes that limit.

### Local tools
- Node 20+, git, Cursor.
- MCP Inspector, for testing tools without Claude: `npx @modelcontextprotocol/inspector`

### Secrets (never commit these)
`.dev.vars` for local and `wrangler secret put` for production:
```
SHOPIFY_STORE_DOMAIN=xxx.myshopify.com
SHOPIFY_CLIENT_ID=...
SHOPIFY_CLIENT_SECRET=...
SHOPIFY_STOREFRONT_TOKEN=...      # public token, also embedded in pages (that's what it's for)
SHOPIFY_API_VERSION=2026-10       # verified working
SHOPIFY_PUBLICATION_ID=gid://shopify/Publication/...   # the Headless storefront's publication (already known)
IMAGE_PROVIDER=workers-ai         # or fal
PUBLIC_BASE_URL=https://storefront-agent.<you>.workers.dev
FAL_KEY=...                       # optional, only if using fal.ai
```

---

## 4. Repo layout

```
storefront-agent/
  README.md  PLAN.md  CLAUDE.md  AGENTS.md  NEXT_PROMPTS.md
  wrangler.jsonc  package.json  tsconfig.json  vitest.config.ts
  worker-configuration.d.ts   generated Worker types (npm run cf-typegen)
  .dev.vars                   gitignored; .dev.vars.example lists the names
  src/
    index.ts             Hono app: /, /mcp, /b/*, /img/*, /assets/*
    env.ts               typed Env (KV, R2, AI, Images, Browser Run bindings + vars)
    mcp/
      server.ts          builds McpServer per request: tools, playbook, product card resource
      playbook.ts        server instructions, brand_playbook tool, launch_brand prompt (both modes)
      app.ts             MCP Apps product card (ui:// resource + card data)
      urls.ts            public URL helpers
      tools/
        research.ts      research_brands
        brand.ts         create_brand, update_brand, get_brand, list_brands
        products.ts      create_product, get_product, update_product
        pages.ts         build_pdp, get_pdp, update_pdp
        images.ts        generate_image, list_images, set_product_images, set_variant_images
        review.ts        review_page
    brand/
      schema.ts          zod schemas: Brand, PdpConfig, sections, https URLs, contrast rule
      store.ts           KV helpers, locked-brand guard
      lint.ts            copy lint (copy_warnings)
      svg.ts             SVG logo sanitiser
    images/
      provider.ts        Workers AI (FLUX.2 [klein] 9B) and fal.ai providers
      prompts.ts         prompt builder per image kind
      store.ts           R2 storage, daily quota, reference loading, preview JPEG
      logo.ts            logo PNG render for reference images (Browser Run)
    review/
      checks.ts          slice planning, palette contrast, summary (pure)
      review.ts          Browser Run session for review_page
    research/
      analyze.ts         fetch + extract design signals from homepages (SSRF-guarded)
    shopify/
      admin.ts           client-credentials token (cached), Admin GraphQL
      storefront.ts      Storefront GraphQL for rendering
      media.ts           product and variant images
    render/
      home.ts            landing page
      layout.ts          page shell, header, footer, cart drawer
      pdp.ts             product page: gallery, buy box, sections
      sections/*.ts      one file per section type
      styleguide.ts      /b/:brand/style
      shop.ts            /b/:brand
      theme.ts           Brand to CSS variables + Google Fonts
      sanitize-html.ts   description HTML allowlist
      cart.js            browser cart + product UI (served at /assets/cart.js)
      assets.ts          versioned static assets (cart.js, MCP Apps client)
  test/                  vitest; fixtures/ holds a sample brand
  scripts/
    audit.ts             npm run audit
    eval-agent.ts        npm run eval:agent (optional)
    lock-brands.mjs      lock or unlock showcase brands in KV
    mcp-from-json.mjs    call one tool with arguments from a JSON file
    migrate-base-url.mjs one-off: rewrote stored URLs for the rename
    lib/mcp.ts           tiny MCP client for scripts
  evals/                 audit.md, runs/<date>.md
  legacy-redirect/       redirect worker for the old address (delete after submission)
```

---

## 5. Data model (`src/brand/schema.ts`)

The engine is category-agnostic: nothing in the schema, renderer or tools assumes coffee. The showcase brands cover coffee (Kaapi Club), bags (Thaila), knitwear (Oonu) and hot sauce (Aanch).

```ts
Brand {
  id: string                 // slug, e.g. "kaapi-club"; create_brand takes an optional preferred slug, suffixed if taken
  name, tagline, category, market   // market defaults to "India"
  story: string              // 2–3 paragraphs, plain text, blank line between paragraphs
  voice: { adjectives: string[2-6]; do: string[1-6]; dont: string[1-6]; sampleLines: string[1-6] }
  palette: { bg, surface, text, muted, primary, onPrimary, accent, border, sale }  // hex (#RGB or #RRGGBB)
                             // enforced: text/bg and onPrimary/primary contrast >= 4.5:1, error names the pair to fix
  typography: {
    display: { family: string; googleFont?: string; weight: number = 400; case: "upper"|"normal" = "normal"; tracking: number = 0 }
    body:    { family: string; googleFont?: string; weight: number = 400 }   // must ship 400, 500, 700
    scale: "compact" | "normal" | "editorial" = "normal"
  }                          // family = plain Google Fonts name (letters, digits, spaces); googleFont only if it differs
  shape: { radius: "none"|"sm"|"md"|"lg"|"pill"; buttonStyle: "solid"|"outline"; borderWeight: 1|2 }
  logo: { wordmark: string; svg?: string; monogram?: string }   // svg is allowlist-sanitised on save and render;
                             // monogram = 1–2 chars for /b/:id/favicon.svg (defaults to initials)
  imagery: { style: string; background: string; props: string[]; avoid: string[] }  // appended to every image prompt
  announcement?: string      // top bar text; must be true
  trustPoints: { icon?: string; label: string }[]   // max 4, shown under the buy buttons; must be true
  references: { url: string; takeaways: string[] }[]   // url is https only (javascript:/data: rejected)
  createdAt, updatedAt: string
  rationale?: { landscape: string[] (max 5); gap: string; nameOptions: { name, why }[] (max 3); chosen: string; why: string }
                             // decision trail, shown on the style guide under "Why this brand"
  mode?: "autopilot" | "guided"   // how the user chose to build it; a later chat keeps it (update_brand switches it)
  locked?: boolean           // showcase brand: every mutating tool refuses it; set only via scripts/lock-brands.mjs
}

PdpConfig {
  brandId, productHandle
  subtitle?: string          // line under the product title, e.g. "Medium roast · Single estate"
                             // (falls back to the product's tags when unset)
  sections: Section[]        // max 12; order = page order, below the buy box
  updatedAt: string
}

Section =                                     // all text is plain; images are any https URL
  | { type: "benefits";      heading?; items: { icon; label }[2-6] }      // icon = named SVG (leaf, truck, shield, heart, star,
                                                                         // sparkle, drop, sun, recycle, hand, box, clock, check,
                                                                         // flame, bean, ruler, feather, mountain, needle, layers) or an emoji
  | { type: "feature_split"; heading; body; image; imageAlt?; imageSide: "left"|"right" = "left" }
  | { type: "notes";         heading; items: { label; value }[1-10]; scale?: { label; value: 1-5 }[0-6] }
  | { type: "how_to";        heading; steps: { title; body }[2-8] }
  | { type: "comparison";    heading; columns: string[2-4]; rows: { label; values: (string|boolean)[] }[2-10] }
                                              // first column = this brand (highlighted); values.length must equal columns.length;
                                              // true/false render as check/cross icons with visually hidden "Yes"/"No"
  | { type: "story";         heading; body; image?; imageAlt? }
  | { type: "gallery_strip"; heading?; images: string[3-8] }
  | { type: "faq";           heading?; items: { q; a }[2-10] }             // native <details>/<summary>
  | { type: "reviews";       heading? }       // designed empty state only: no stars, counts or quotes
  | { type: "related";       heading? }       // other products tagged brand:<id>; hidden when there are none
```

**How sections map across categories**

| Section | Coffee | Bags | Knitwear / apparel | Skincare / snacks (same idea) |
|---|---|---|---|---|
| `notes` (+ `scale`) | Tasting notes, origin, process; roast / body / acidity meters | Materials, dimensions, strap length, weight | Yarn, knit, weight, fit, length; warmth / softness / stretch meters | Ingredients, pack size; intensity meters |
| `how_to` | Brew guide | Care instructions | Care instructions, styling tips | Routine / how to use, recipes |
| `comparison` | Us vs instant coffee vs café | Us vs fast-fashion bag | Us vs mall sweater | Us vs the usual alternative |
| `feature_split` | Brew method callout | Design detail (closure, pockets) | Construction detail | Hero ingredient |
| `story` | Estate / roaster story | Workshop story | Makers and origin | Founder story |
| `benefits` | Roast, origin, brew methods | Pockets, strap, closure | Warmth, fibre, mendability | Key claims (must be true) |
| `gallery_strip` | Lifestyle and texture shots | Detail shots | Close-ups of the knit | Texture and lifestyle |
| `faq`, `reviews`, `related` | Same everywhere | | | |

KV keys: `brand:<id>`, `brands:index` (array of `{ id, name, category, createdAt }` for list_brands), `pdp:<brandId>:<handle>`, `shopify:admin_token`, `shopify:publication_id` (only when `SHOPIFY_PUBLICATION_ID` is unset).

**Theming** (`src/render/theme.ts`): every brand field that affects looks becomes a CSS custom property; pages and sections use only those.
`palette.*` → `--bg`, `--surface`, `--text`, `--muted`, `--primary`, `--on-primary`, `--accent`, `--border`, `--sale`.
`typography` → `--font-display`, `--font-body`, `--display-weight`, `--display-case`, `--display-tracking`, `--display-leading`, `--scale` (compact 0.92 / normal 1 / editorial 1.14 on headings).
`shape.radius` → `--radius-btn`, `--radius-card`, `--radius-img`. `shape.borderWeight` → `--border-w`, `--btn-border-w`.
`shape.buttonStyle` → `--btn-bg/fg/border/shadow` (solid = filled primary CTA, chunky offset shadow when radius is pill; outline = bordered CTA, and the secondary action becomes an underlined text button).
One Google Fonts stylesheet per family, so one bad family can't break the other; create/update_brand warn if Google rejects a family or weight.

---

## 6. MCP tools (what Claude sees)

Write tool descriptions carefully. They are the agent's instructions, and Claude picks tools based on them.

| Tool | Input | Does | Returns |
|---|---|---|---|
| `research_brands` | `urls: string[]` (2–8), `focus?` | For each URL, fetches the homepage and, if it's a Shopify store, `/products.json?limit=10`. Extracts the theme-color meta, the most frequent hex/rgb colours in inline and linked CSS (cap the CSS fetched), font families (including `@font-face`, classified serif/sans/display/mono; icon fonts dropped) and Google Fonts links, nav labels, h1–h3 text, CTA button texts, variant-price quartiles (median, p25–p75) and currency, announcement bar text, and section headings. | Structured JSON per site + a cross-site summary (common colours, font styles, recurring sections, each site's price band plus an overall p25–p75 of the site medians, tone hints) |
| `create_brand` | full `Brand` minus id/createdAt | Validates, makes the slug unique, saves to KV | `brand_id`, `style_guide_url` |
| `update_brand` | `brand_id`, partial Brand | Merges and saves | updated brand, style guide URL |
| `get_brand` / `list_brands` | — | Reads KV | brand(s) |
| `generate_image` | `brand_id`, `subject`, `kind: packshot\|lifestyle\|detail\|texture\|flatlay`, `aspect: square\|portrait\|landscape` (1024², 832×1216, 1216×832), `label_text?`, `reference_image_urls?` (max 4, own `/img/` or Shopify CDN; shrunk to 512px via the Images binding) | Builds the prompt as subject + kind template + brand.imagery + text rule (exact `label_text`, else no text) + safety rules, calls the provider (Workers AI FLUX.2 klein 9B, or fal flux-2-pro when `IMAGE_PROVIDER=fal`), stores in R2 at `images/<brandId>/<uuid>.<ext>` with metadata. Cost guard: 40 per brand and 150 total per UTC day (KV counters) | `image_url` (public `/img/...`), `prompt_used`, `seconds` |
| `list_images` | `brand_id` | Lists the brand's R2 images | url, kind, aspect, subject, createdAt |
| `set_product_images` | `brand_id`, `handle`, `image_urls[]`, `mode: replace\|append` | `productUpdate(media:)` to add; for replace, `fileUpdate(referencesToRemove)` detaches the old media (productCreateMedia/productDeleteMedia are deprecated in 2026-10) | new media ids and status, `pdp_url` |
| `set_variant_images` | `brand_id`, `handle`, `option_name`, `images: { [optionValue]: url }` | Appends any missing image, waits until it is READY, then `productVariantAppendMedia` (2026-10; one media id per variant) onto every variant with that option value. A variant that already has different media is detached first. | media id and variant count per value, `pdp_url` |
| `create_product` | `brand_id`, `title`, `description_html`, `product_type`, `tags`, `options` (e.g. Size, Grind), `variants[]` (option values, price, compareAtPrice?, sku), `image_urls[]`, `inventory?` | Admin `productSet` (product + options + variants + files from `originalSource` URLs), vendor = brand name, tag `brand:<id>`, status ACTIVE, then `publishablePublish` to the Headless storefront publication (look up the publication id once, cache it) | `handle`, `product_id`, variant ids, admin URL |
| `build_pdp` | `brand_id`, `product_handle`, `sections[]` | Validates and saves PdpConfig | `pdp_url` |
| `update_pdp` | `brand_id`, `product_handle`, `sections` (replace) or `patch` ops (insert/move/remove/edit section at index) | Saves | `pdp_url` |

The playbook text lives once in `src/mcp/playbook.ts` and is exposed three ways, because clients differ in what they surface: short server `instructions` ("call brand_playbook before starting a new brand"), the MCP prompt `launch_brand(category, market = India, audience?, price_point?, notes?, mode = ask)`, and a read-only tool `brand_playbook(mode?)`.

**Two modes.** Step 0 picks the mode from the user's words ("just build", "surprise me" → autopilot; "help me", "let's", "I have some ideas" → guided) or asks one short question offering both. Autopilot has no checkpoints: assumptions in one line at the start, links and a 3-line summary at the end. Guided stops at six checkpoints and waits for a reply before the next tool call: G1 brief questions, G2 landscape + positioning + names (after research_brands), G3 style guide (after create_brand), G4 products and prices table (before create_product), G5 first packshot only, G6 planned sections (before build_pdp). The user can switch at any time. Each step is stored once with optional guided and autopilot lines, and `playbookFor(mode?)` renders either the full playbook (step 0 + both) or one mode's flow, so the three doors can't drift.

**Quality loop (Prompt 3).** Writing rules (no em dashes or exclamation marks, a banned-phrase list, plain specific sentences, varied list lengths, plain headings) live in the playbook. `src/brand/lint.ts` checks user-facing copy and create_brand, update_brand, create_product, update_product, build_pdp and update_pdp return `copy_warnings` (never blocking); step 9 says to fix them first. Layout is 5 to 7 sections. `generate_image` also returns a 512px JPEG preview (Images binding) as MCP image content; the playbook has Claude look at each packshot, regenerate once if the label is wrong, then request the remaining shots in parallel. Image prompts use realism cues (natural daylight, lived-in settings, candid framing, small imperfections). `update_product` edits title, description and type. `set_product_images` keeps images already on the product (matched by file name) and reorders to the requested order. The landing page at `/` lists the brands, the connector URL and example prompts.

**Review and logo (Prompt 4).** Browser Run (formerly Browser Rendering) binding `BROWSER`. `review_page` opens one Puppeteer session per call (`@cloudflare/puppeteer` 2.0.1) with a domain allowlist (guardrails), waits for network idle and every image, measures in the page (overflow, broken images, sections, gallery, add to cart), hides fixed bars, and returns up to 3 JPEG slices of 1200px (whole page if it fits, else top, middle and bottom) plus palette contrast and copy lint. 60 per day (KV counter `quota:review:<day>`). The playbook runs it at desktop and mobile after build_pdp, at most 2 fix rounds. `generate_image use_logo_reference` renders the logo (SVG, or the wordmark in the display font) to a PNG on white with a Browser Run screenshot quick action, caches it in R2 under a hash, and adds it as the last reference image; white, not transparent, because references become JPEG.

**MCP Apps product card (Prompt 5).** `@modelcontextprotocol/ext-apps` 2.0.4 (matches `@modelcontextprotocol/server` 2.x). Resource `ui://storefront-agent/product-card.html` registered with `registerAppResource`; `_meta.ui.csp.resourceDomains` = own origin, cdn.shopify.com, Google Fonts; `_meta.ui.domain` = Claude's `<sha256(server URL)[0:32]>.claudemcpcontent.com`. build_pdp and get_product carry `_meta.ui.resourceUri` (plus the deprecated `ui/resourceUri`) and return `structuredContent.product_card`; text content unchanged for fallback. Quality checks (Prompt 6): `scripts/audit.ts` (`npm run audit`, tsx) audits every brand through the public MCP endpoint and pages, reusing src/brand/lint.ts and src/review/checks.ts, and writes evals/audit.md. `scripts/eval-agent.ts` (`npm run eval:agent`, optional, needs ANTHROPIC_API_KEY) runs 3 briefs through the Messages API with the MCP connector, audits and archives the new brands, and writes evals/runs/<date>.md. New read-only tool `get_pdp`. The App client bundle (`app-with-deps.js`, 540 KB) is loaded as a wrangler Text module and served at `/assets/mcp-app.js` with CORS and a version query.

The steps, addressed to Claude: restate the brief (at most one question, only if the category is unclear); web-search 4–8 brands then `research_brands`; a 5-bullet landscape, a positioning gap and 3 original names; `create_brand`; 1 hero product priced inside the researched band; about 10 images (packshot first, one packshot per colour attached with `set_variant_images`, label text once and small); `create_product` then `set_product_images`; `build_pdp` with 6–9 sections whose benefits do not repeat the trust points; finish with the three links and use update tools for edits. A failed call is fixed from the error, not retried blindly.

---

## 7. The PDP (what "looks like a real brand" means)

Reference patterns from Gully Labs and JustPour: announcement bar, star ratings near the title, variant selector chips, quantity stepper, struck-through price with an "% OFF" badge, benefit tag row, comparison table (us vs alternatives), "how to" / recipe section, FAQ accordion, strong lifestyle photography, short and playful copy.

**Layout (desktop / mobile)**
- Announcement bar → header (wordmark, minimal nav, cart icon with count)
- **Buy box:** gallery on the left (main image + thumbnails, swipe on mobile), info on the right: title, short subtitle, rating row, price (+ compare-at, % OFF badge), variant chips per option (unavailable variants disabled), qty stepper, **Add to cart** (primary), **Buy now** (creates cart then goes straight to checkout), 3 small trust points, short description
- Sections from PdpConfig in order
- **Sticky add-to-cart bar on mobile** once the buy box scrolls out of view
- Footer
- **Cart drawer:** slides in on add, line items with qty +/− and remove, subtotal, **Checkout** button → `checkoutUrl`

**Theming:** `render/theme.ts` turns the Brand into CSS custom properties (`--bg`, `--primary`, `--radius`, `--font-display`, …) plus a Google Fonts `<link>`. Section components use only those variables, so changing the brand restyles every page.

**Data:** the server fetches the product live via the Storefront API at render time: title, descriptionHtml (run through the allowlist sanitiser in `render/sanitize-html.ts`), images, options, variants (id, price, compareAtPrice, availableForSale, selectedOptions), and quantityAvailable if permitted. Variant data is embedded as JSON for the client script.

**Cart module (`cart.js`, browser):** calls the Storefront API directly with the public token.
- `cartCreate` on first add, then saves the cart id in `localStorage` per brand (wrapped in try/catch)
- `cartLinesAdd`, `cartLinesUpdate`, `cartLinesRemove`
- `cart(id)` to rehydrate on load; if the cart has expired, clear it and start fresh
- Checkout: `window.location = cart.checkoutUrl` (add the `channel=headless-storefronts` param if needed)

**Honesty rules (also good engineering):**
- **No invented customer reviews.** The `reviews` section renders a designed empty state ("Be the first to review"). The rating row is hidden until real reviews exist.
- Urgency labels ("Only N left") appear only from real `quantityAvailable`.
- Brand content is original. Research extracts patterns, never assets or copy.

**Quality bar:** Lighthouse-friendly (semantic HTML, alt text, lazy images), no layout shift on variant change, keyboard-accessible variant chips and drawer, looks right at 375px wide.

---

## 8. Build phases

Each phase ends with something you can test. Times are rough estimates.

| # | Phase | Done when | Est. |
|---|---|---|---|
| 0 | Setup checklist (section 3) | You have all the secrets | 45m |
| 1 | Skeleton Worker + MCP with `ping` tool, deployed | Inspector lists `ping`; Claude connector works on the deployed URL | 45m |
| 2 | Shopify admin client + `create_product` (hardcoded test brand) | Product appears in admin, published to Headless | 1h |
| 3 | **PDP with hardcoded theme + working cart/checkout** | You can add to cart and pay with Bogus Gateway | 2h |
| 4 | Brand schema, KV, theming, `create_brand`/`update_brand`/`build_pdp`/`update_pdp`, style guide page | Two different brands render visibly differently from their schemas | 1.5h |
| 5 | Images: provider, R2, `/img`, `generate_image`; product images via URL | Generated images on the PDP and in Shopify | 45m |
| 6 | `research_brands` | Returns useful structured output for gullylabs.com + getjustpour.com | 1h |
| 7 | Playbook prompt + instructions, end-to-end run in Claude, polish, README, demo | A cold prompt produces a shoppable branded PDP | 1.5h+ |

Phase 3 carries the most risk, so it comes before the brand system.

---

## 9. Testing

- **Unit:** `npm test` (vitest, `test/`): sanitisers, schema rules, research host blocking, money helpers. `npm run deploy` runs it first.
- **Local:** `wrangler dev`, then point the MCP Inspector at `http://localhost:8787/mcp`.
- **Images into Shopify** need a public URL. Test `create_product` with images only after deploying, or use any public placeholder image locally.
- **Claude:** add the deployed `https://…workers.dev/mcp` as a custom connector, start a new chat, and run `launch_brand` or type "Create a specialty coffee brand for India and build its product page".
- **Checkout:** add to cart → Checkout → Bogus Gateway card `1` → the order appears in admin.

## 10. README / write-up (for the reviewer)
- One-paragraph pitch + the connector URL + 3 example prompts
- The architecture diagram (section 1) and why Claude is the agent
- Tool list
- Known limits and next steps: homepage/collection pages, real reviews app, auth, multi-store

---

## 11. Cursor prompts (historical: phases 1 to 7; later work is in NEXT_PROMPTS.md)

Use Agent mode. Paste one phase at a time; don't move on until the "done when" check passes. If Cursor drifts, say: "Re-read PLAN.md section X and fix to match."

### Prompt 1 — skeleton
```
Read PLAN.md fully. Implement Phase 1 only.
Create a Cloudflare Workers TypeScript project in this repo following section 4's layout (create only the files needed now).
- Use hono for routing, @modelcontextprotocol/sdk McpServer, and Cloudflare's `agents` package createMcpHandler for a stateless Streamable HTTP MCP endpoint at /mcp. Check the current Cloudflare docs/template (cloudflare/ai demos "remote-mcp-authless") for the exact API and follow it.
- Register one tool `ping` that returns "pong" plus the server time.
- wrangler.jsonc with bindings: KV `BRANDS`, R2 `IMAGES` (bucket brandforge-images), Workers AI `AI`, plus vars typed in an Env interface. Add .dev.vars.example listing the secrets from PLAN.md section 3 and gitignore .dev.vars.
- GET / returns a tiny HTML page saying what this server is.
- npm scripts: dev, deploy, typecheck.
Then tell me the exact commands to create the KV namespace and R2 bucket and where to paste the ids, and how to test with the MCP Inspector.
```

### Prompt 2 — Shopify admin + create_product
```
Read PLAN.md sections 2, 3, 5, 6. Implement Phase 2.
- src/shopify/admin.ts: get an Admin API token with the client credentials grant (POST https://{shop}/admin/oauth/access_token, grant_type=client_credentials, client_id, client_secret). Cache it in KV `shopify:admin_token` with its expiry and refresh 5 minutes early. Export a typed graphql<T>(query, variables) helper that throws on `errors` and on mutation userErrors.
- Find the Headless storefront publication id (query publications, pick the one whose name matches the Headless storefront; allow override via env SHOPIFY_PUBLICATION_ID) and cache it.
- create_product tool per section 6: use productSet (synchronous) with productOptions, variants (optionValues, price, compareAtPrice, sku), files from image_urls via originalSource, vendor, tags, status ACTIVE. Then publishablePublish to the headless publication. Return handle, ids, and the admin URL.
- For now the brand comes from a hardcoded test object; Phase 4 will replace it.
- Verify field names against the Admin GraphQL docs for the version in SHOPIFY_API_VERSION.
Give me a sample tool input I can paste into the Inspector for a coffee product with Size (250g, 500g) and Grind (Whole bean, Filter, Espresso) options.
```

### Prompt 3 — PDP + cart (the important one)
```
Read PLAN.md section 7 carefully. Implement Phase 3 with a HARDCODED theme object (Phase 4 makes it dynamic, so use CSS variables from the start).
- Route GET /b/:brand/p/:handle: server-side fetch of the product from the Storefront API (src/shopify/storefront.ts, public token header X-Shopify-Storefront-Access-Token) and render full HTML: announcement bar, header with cart icon/count, buy box (gallery with thumbnails + mobile swipe, title, price with compare-at and % OFF badge, variant chips per option with unavailable states, qty stepper, Add to cart, Buy now), a placeholder for sections, sticky mobile ATC bar, footer, cart drawer.
- src/render/cart.js (vanilla JS, served at /assets/cart.js): cartCreate / cartLinesAdd / cartLinesUpdate / cartLinesRemove / cart query against the Storefront API from the browser. Persist the cart id in localStorage per brand inside try/catch; handle expired carts. The drawer opens on add and shows lines, qty +/-, remove, subtotal, and a Checkout button that redirects to checkoutUrl with the query param channel=headless-storefronts appended (dev stores can't remove their password, and this param keeps checkout from hitting the password page). Buy now = create a fresh cart with just that variant and redirect.
- Variant selection updates price, compare-at, availability, the main image (if the variant has one), and the URL ?variant= without reload or layout shift.
- Mobile-first, accessible (buttons not divs, aria-expanded on drawer, focus trap, Esc closes).
- No fake reviews, no fake urgency (PLAN.md honesty rules).
Make it look like a polished Indian D2C brand page: generous whitespace, bold display type, chunky rounded buttons, a strong primary colour.
```

### Prompt 4 — brand system
```
Read PLAN.md sections 5, 6, 7. Implement Phase 4.
- src/brand/schema.ts zod schemas exactly as section 5 (export TS types). src/brand/store.ts KV helpers.
- src/render/theme.ts: Brand → CSS variables + Google Fonts link. Replace the hardcoded theme in the PDP with the brand looked up from KV by :brand.
- Implement every Section type in src/render/sections/*.ts and render PdpConfig sections in order under the buy box. `related` = other products with tag brand:<id> via Storefront API.
- Tools: create_brand, update_brand, get_brand, list_brands, build_pdp, update_pdp (support replace and patch ops). Write rich tool descriptions: they are what Claude reads.
- GET /b/:brand/style: style guide page (logo/wordmark, palette swatches with hex, type specimens, buttons, voice do/don't, imagery notes).
- create_product now takes brand_id and uses the brand's name as vendor.
- Add a seed script or Inspector sample inputs for two very different brands (e.g. a bold streetwear-style coffee brand and a calm minimal one) so I can see theming work.
```

### Prompt 5 — images
```
Read PLAN.md sections 2 and 6. Implement Phase 5.
- src/images/provider.ts: interface ImageProvider { generate(prompt, aspect): Promise<{bytes, contentType}> }. WorkersAiProvider uses env.AI with @cf/black-forest-labs/flux-2-klein-9b (https://developers.cloudflare.com/workers-ai/models/flux-2-klein-9b/) (check the Workers AI docs for the current input format; FLUX.2 models take multipart form data) and returns decoded base64. FalProvider uses fal-ai/flux-2-pro via REST when env.FAL_KEY is set and env.IMAGE_PROVIDER=fal.
- Prompt builder: subject + kind template (packshot = studio product shot on seamless background, soft shadow; lifestyle = in-use scene in the target market; detail = macro texture; texture = abstract brand background) + brand.imagery.style/background/props, and "avoid" from brand.imagery.avoid. No real people's likeness, no other brands' logos.
- Store in R2 under images/<brandId>/<uuid>.<ext>; GET /img/* serves from R2 with long cache headers.
- generate_image tool returns the absolute PUBLIC_BASE_URL image URL.
```

### Prompt 6 — research
```
Read PLAN.md section 6 (research_brands). Implement Phase 6 in src/research/analyze.ts.
- Fetch each URL with a browser-like User-Agent and a timeout; parallelise with a limit of 4; cap HTML at ~1.5MB and at most 3 linked stylesheets at ~500KB each.
- Extract: <title>, meta description, theme-color, og:image, Google Fonts families + font-family declarations (rank by frequency), colours (hex/rgb in CSS, rank by frequency, drop near-white/near-black duplicates, return the top 8), nav link labels, h1–h3 texts (first 20), button/CTA texts, announcement bar text if detectable.
- If the site is Shopify (detect via Shopify.theme / cdn.shopify.com), fetch /products.json?limit=10: return product titles, product types, option names, and a price band (median and p25–p75 of variant prices, not catalogue min/max) plus currency if found.
- Return per-site results and a summary: common colour families, serif/sans/display/mono tendencies, recurring section types, each site's price band plus an overall p25–p75 of the site medians, and up to 10 tone hints from description, headings and hero copy (UI chrome filtered). Never fail the whole call because one site failed; report per-site errors.
Test on https://gullylabs.com and https://getjustpour.com.
```

### Prompt 7 — agent playbook + polish
```
Read PLAN.md section 6 (playbook) and 10. Implement Phase 7.
- src/mcp/playbook.ts: server `instructions` (short) and an MCP prompt `launch_brand` with args category, market (default India), notes. Write the 9-step playbook from PLAN.md as the prompt text, addressed to Claude.
- Review every tool description for clarity: when to use it, required inputs, what it returns, and limits.
- Write README.md per section 10.
- Then list anything in PLAN.md that is not yet implemented or differs from the plan.
```
