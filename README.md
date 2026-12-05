# Storefront Agent

Storefront Agent is a hosted MCP server that turns Claude into a brand-building agent. Give it a brief such as "create a coffee brand", and it researches how brands in that category look, designs an original brand, generates product images, creates the products in Shopify, and publishes a product page with add to cart and Shopify checkout. The engine is category-agnostic: coffee, bags, knitwear and hot sauce are sample data, not special cases.

Landing page, with the connector URL, the sample brands and example prompts: https://storefront-agent.msc-test.workers.dev

## Features

- **Research.** `research_brands` reads 2 to 8 reference homepages and returns palettes, fonts, headings, tone samples and price bands. Claude uses the patterns and writes original names and copy.
- **Brand system.** Palette (contrast checked), Google Fonts, shape, voice, imagery rules and an SVG logo. Every page restyles from it, and each brand gets a style guide.
- **Decision trail.** Each brand can store its rationale: what the research found, the gap, the names considered and why one won. The style guide shows it near the top under "Why this brand", next to the brands that were looked at.
- **Images with a self-check.** `generate_image` returns a 512px preview with the result, so Claude looks at each packshot. If the label text is wrong or doesn't match the wordmark, the playbook has it regenerate once with a more specific description. The other shots for a product are requested in parallel.
- **Page review.** `review_page` opens the finished product page in a real browser (Cloudflare Browser Run) at desktop and mobile widths. It returns up to 3 screenshots plus checks: console errors, failed requests, broken images, horizontal overflow at 375px, low-contrast palette pairs and copy warnings. The playbook has Claude review both widths after building the page and fix what it finds, at most 2 rounds.
- **Logo on the packaging.** `generate_image` can attach the brand's own logo (rendered from its SVG to a PNG and cached) as a reference image, so packshot labels carry the real logo instead of an invented one.
- **Product card in the chat (MCP Apps).** `build_pdp` and `get_product` link to an interactive card (`ui://storefront-agent/product-card.html`): the product gallery, price, variant chips that swap the image and price, and buttons that open the product page (with the chosen variant) and the style guide. See "Product card in Claude" below.
- **Copy lint.** Every tool that writes copy returns `copy_warnings` for em dashes, exclamation marks and a list of overused phrases ("elevate", "curated", "not just", "hits different" and others), with where each one is. Claude fixes them with the update tools before finishing.
- **Real Shopify products and checkout.** Products, variants and images are created through the Admin API. The page reads them live, the cart uses the Storefront API, and checkout is Shopify's.
- **Two modes.** Autopilot or guided, described below.

## Try it

Connector URL (no auth; this is a demo store):

```
https://storefront-agent.msc-test.workers.dev/mcp
```

In Claude, go to **Customize > Connectors > Add > Custom > Web**, paste that URL and leave authentication empty (name it Storefront Agent if asked). Start a new chat. The server instructions tell Claude to call `brand_playbook` before a new brand. If your client lists MCP prompts, you can also start from the `launch_brand` prompt (category, market, audience, price point, notes).

Three briefs, three categories:

- Create a specialty coffee brand for India and build its product page, with one hero coffee I can add to cart.
- Create a ceramic tableware brand for people setting up a first apartment in India. One hero product, prices inside what similar brands charge.
- Create a kids' stationery brand sold in India, playful and calm, and publish one hero product with working checkout.

## Two modes

Claude works in one of two modes. It picks one from how you phrase the request, or asks you once if it can't tell. You can switch at any time: say "just finish it" to hand over the rest, or "wait, let me choose" to take back the next decision.

**Autopilot.** Claude makes every decision and runs to the end. It states its assumptions in one line at the start and finishes with the links and a 3-line summary of what it decided.

> Just build me a premium tea brand for India, surprise me. One hero product I can buy.

**Guided.** Claude stops at six checkpoints and waits for your answer each time:

1. A few questions about the audience, price point and vibe.
2. Research findings, positioning options and three name options.
3. The style guide, to approve or change.
4. The products, options and prices, to approve or edit.
5. The first packshot.
6. The planned page sections.

> Help me create a skincare brand for men in their 20s. I have some ideas about the look.

The chosen mode is saved on the brand, so a later chat about the same brand keeps working the same way. `brand_playbook` takes an optional `mode`. The `launch_brand` prompt takes `mode` = `autopilot`, `guided` or `ask` (the default).

Pages already on the server:

- [Kaapi Club](https://storefront-agent.msc-test.workers.dev/b/kaapi-club/p/chikmagalur-chaos-blend) (coffee) · [style guide](https://storefront-agent.msc-test.workers.dev/b/kaapi-club/style)
- [Thaila](https://storefront-agent.msc-test.workers.dev/b/thaila/p/campus-sling) (bags) · [style guide](https://storefront-agent.msc-test.workers.dev/b/thaila/style)
- [Oonu](https://storefront-agent.msc-test.workers.dev/b/oonu/p/dhauladhar-crewneck) (knitwear) · [style guide](https://storefront-agent.msc-test.workers.dev/b/oonu/style)
- [Aanch](https://storefront-agent.msc-test.workers.dev/b/aanch/p/jolokia-45) (hot sauce) · [style guide](https://storefront-agent.msc-test.workers.dev/b/aanch/style)

Each brand also has a shop at `/b/<brand>`.

**Test checkout.** Add to cart, then Checkout. The store uses Shopify's Bogus Gateway: card number `1`, any future expiry, any CVV. A successful order shows in the Shopify admin. Prices are in INR and checkout is in English (`/en-in`).

## Product card in Claude

Clients that support MCP Apps render the result of `build_pdp` and `get_product` as a small product card inside the chat. It shows the gallery with thumbnails, the brand name, title and subtitle, the price with any sale badge, and variant chips. Picking a colour or size updates the price and switches to that variant's image. "Open product page" and "Open style guide" ask the host to open the page in a new tab, and the product page link carries the chosen variant. Add to cart and checkout stay on the product page, where Shopify handles them.

How it is built:
- The card is a `ui://` HTML resource (`text/html;profile=mcp-app`) using the official MCP Apps client, served from this server at `/assets/mcp-app.js`, not from a public CDN. Its CSP allows only this server, cdn.shopify.com and Google Fonts.
- The tools send the card data as `structuredContent`. The card builds its DOM with `textContent` and accepts only https image and link URLs. It holds no secrets.
- **Fallback:** the tools' text result is unchanged, so clients without MCP Apps (Claude Code, the MCP Inspector, older clients) show the same JSON as before, and Claude reads the same data either way.
- Claude's documentation says interactive UI in custom connectors is not enabled in every organization, so whether the card appears depends on the account. It was verified with a minimal MCP Apps host that loads the real card and tool result from the live server.

## Why Claude is the agent

The reviewer only prompts in Claude. Storefront Agent does not contain a second model loop. Claude plans, searches, names, writes and decides which tool to call. The Worker does the parts Claude cannot do itself: fetch and analyse reference sites, store the brand, generate images, talk to Shopify, and host the pages. One playbook (`src/mcp/playbook.ts`) is exposed three ways, because clients surface different things: a short server instruction, the `launch_brand` prompt, and a read-only `brand_playbook` tool.

```
 Reviewer types in Claude ──▶ Claude (the agent: plans, decides, writes copy)
                                   │  calls tools over MCP
                                   ▼
            ┌──────────── Cloudflare Worker (one deploy, one URL) ────────────┐
            │  /mcp            MCP server: the tools below                     │
            │  /b/:brand/p/:handle   server-rendered PDP (the brand's page)    │
            │  /b/:brand/style       brand style guide page                    │
            │  /b/:brand             shop page                                 │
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

## Tools

| Tool | What it does |
|---|---|
| `ping` | Health check. Returns `pong` and the server time. |
| `brand_playbook` | Returns the playbook. Call it before a new brand. Optional `mode` (autopilot or guided) returns just that mode's flow. |
| `launch_brand` | MCP prompt. Same playbook, with the brief and the mode (autopilot, guided or ask) filled in. |
| `research_brands` | Fetches 2–8 homepages and returns colours, fonts, headings and price bands. |
| `list_brands` | Lists saved brands so a new id does not collide. |
| `create_brand` | Saves identity, palette, type, voice, imagery rules and logo. |
| `update_brand` | Edits a brand in place. Nested objects merge. |
| `get_brand` | Returns the saved brand plus style guide and shop URLs. |
| `generate_image` | Generates one on-brand image, returns its public URL and a 512px preview Claude can look at. `use_logo_reference` puts the real logo on packaging. |
| `list_images` | Lists images already generated for a brand, so they can be reused. |
| `create_product` | Creates an ACTIVE Shopify product and publishes it to the Headless channel. |
| `get_product` | Reads the product the storefront can see, including variant ids and prices. |
| `set_product_images` | Sets the product gallery in the order given. Images already on the product are kept, not re-uploaded. |
| `set_variant_images` | Attaches one image per option value (usually Colour), so the gallery follows the chip. |
| `build_pdp` | Sets the subtitle and the 5 to 7 sections under the buy box. |
| `get_pdp` | Returns a page's subtitle and sections in order, so edits use the right indices. Read-only. |
| `update_pdp` | Edits that layout with insert, remove, move or edit. |
| `review_page` | Opens the live product page in a real browser (desktop or mobile) and returns screenshots plus checks. Read-only. |
| `update_product` | Rewrites a product's title, description or type in Shopify, e.g. to fix copy warnings. |

## How Shopify is used

Creating and selling are different APIs, on purpose.

- **Admin API** (client-credentials token, cached in KV) creates the product, publishes it to the Headless sales channel, and attaches images to the product and to variants.
- **Storefront API** (public token, Headless channel) is what the product page and the cart in the browser use to read the product, create a cart and get a `checkoutUrl`.
- **Checkout is Shopify's.** We never build a payment page. The cart appends `channel=headless-storefronts` to the checkout URL so a password-protected dev store still opens checkout.

A brand is a vendor plus a `brand:<id>` tag on one development store. Stores cannot be created through the API, so every brand shares this store and is separated by that tag.

## Quality checks

`npm run audit` checks every brand on the live server without an LLM or any secret. For each product page it checks:
- the page returns 200;
- a Storefront API cart with the first available variant returns a checkout URL;
- every text colour pair in the palette is at least 4.5:1;
- the copy lint finds nothing in the brand, page or product;
- the page shows 5 to 7 content sections;
- there are at least 5 product images, and each colour has its own image;
- the visible page has no em dashes;
- images come only from this server and cdn.shopify.com.

It also reports page weight. It reuses the server's own lint and contrast code, and writes `evals/audit.md`.

Latest run (2026-12-05 13:24 UTC, 4 of 4 pages pass):

| Brand | Product | PDP | Cart | Contrast | Copy warnings | Sections | Images | Variant images | Em dashes | Other image hosts | Weight (HTML + images) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Kaapi Club | chikmagalur-chaos-blend | ✓ 200 (424 ms) | ✓ | ✓ | ✓ 0 | ✓ 7 | ✓ 5 | n/a | ✓ 0 | ✓ none | 49 KB + 966 KB |
| Thaila | campus-sling | ✓ 200 (433 ms) | ✓ | ✓ | ✓ 0 | ✓ 7 (8 saved) | ✓ 7 | ✓ 3 colours, 3 images | ✓ 0 | ✓ none | 50 KB + 3610 KB |
| Oonu | dhauladhar-crewneck | ✓ 200 (418 ms) | ✓ | ✓ | ✓ 0 | ✓ 7 (8 saved) | ✓ 7 | ✓ 3 colours, 3 images | ✓ 0 | ✓ none | 51 KB + 4962 KB |
| Aanch | jolokia-45 | ✓ 200 (423 ms) | ✓ | ✓ | ✓ 0 | ✓ 7 | ✓ 5 | n/a | ✓ 0 | ✓ none | 48 KB + 1582 KB |

The audit also shows where to improve next: the section images (feature split, gallery strip) are served from `/img/` at their full generated size, about 1 MB each, while Shopify's CDN images arrive resized. That is most of the image weight above.

`npm run eval:agent` is the optional agent eval. With `ANTHROPIC_API_KEY` set, it runs 3 briefs in different categories (tea, candles, men's skincare) through the Claude API with this server connected through the MCP connector, unattended and in autopilot. It records tool calls, tool errors, web searches, images, tokens and time per brief, audits the brands they create, and writes `evals/runs/<date>.md`. Then it archives those brands: products get the tag `brand:eval` and status ARCHIVED, and the brand is locked and taken off the landing page. Each brief costs a few dollars. `--dry-run` checks the setup without calling Claude.

## Safety and honesty

- **SSRF.** `research_brands` accepts https URLs only, rejects localhost, private hosts and raw IPs, caps redirects, and caps how much HTML and CSS it will read. Image references are limited to this server's own `/img/` URLs and `cdn.shopify.com`.
- **Untrusted research.** Fetched pages are data. The playbook tells Claude to use patterns (palette, type, price band, tone) and to write original names, logos and copy.
- **Stored XSS.** Product descriptions pass through an allowlist sanitiser (p, br, lists, strong/em/b/i, h3/h4, and links with an https href only) in `create_product` and again when the page renders, since a description can also be edited in Shopify admin. Every URL a brand stores (references, images) must be https, so `javascript:` and `data:` links are rejected. Logos go through an SVG allowlist.
- **Showcase brands are read-only.** Kaapi Club, Thaila, Oonu and Aanch carry `locked: true`. Every tool that changes a brand, its pages, products or images refuses them, so a stranger with the link can't deface the demo. The flag is toggled with `node scripts/lock-brands.mjs`, never through MCP.
- **Tests.** `npm test` (vitest) covers the sanitisers, schema rules, research host blocking and money helpers. `npm run deploy` runs it first.
- **Cost.** Image generation is capped at 40 images per brand per day and 150 per day across brands. `review_page` is capped at 60 per day; each review uses about 6 to 9 seconds of Browser Run time, and Workers Paid includes 10 browser hours a month.
- **Browser sessions are allowlisted.** `review_page` runs Browser Run with guardrails: the browser may only load this server, cdn.shopify.com, the store domain and Google Fonts. Anything else is blocked and reported. One brand is about 8–12 images.
- **No invented proof.** Reviews render an empty state. The playbook forbids invented reviews, ratings, stock counts and certifications, and it forbids repeating the trust points inside the benefits section.

## Known limitations

- After a successful test order, Shopify's **Continue shopping** link goes to the password-protected Online Store. Dev stores cannot turn that password off. Checkout itself is reachable; the page after the order is not. Our product pages live on workers.dev and are unaffected.
- **One store.** Every brand is a vendor on `msc-test-sj.myshopify.com`.
- **The MCP endpoint is authless.** Anyone with the link can call the tools, and a brand anyone creates appears on the landing page (showcase brands are listed first and can't be edited). That matches the brief and is acceptable only because the store is a dev store with a test gateway.
- **KV read-modify-write races.** `brands:index` and the image quota counters are read, changed and written back. Two `create_brand` calls at the same moment can drop one index entry (the brand itself is still saved and reachable), and the quota can overshoot by a call or two. Fine for a demo; a Durable Object per counter is the real fix.
- **Images are AI-generated** with [FLUX.2 [klein] 9B](https://developers.cloudflare.com/workers-ai/models/flux-2-klein-9b/) on Workers AI, a model from Black Forest Labs' [FLUX.2](https://bfl.ai/models/flux-2) family. They are illustrations of the product, not photographs of a real item. [FLUX.2 [pro]](https://fal.ai/models/fal-ai/flux-2-pro) on fal.ai is an optional upgrade behind `IMAGE_PROVIDER=fal`.

## Next

- A homepage and collection pages per brand, beyond the single shop grid.
- A real reviews app, once there are real orders to review.
- Authentication on `/mcp` before this points at anything but a dev store.
- More than one Shopify store, if brands should not share a catalogue.
- Resized section images: the feature split and gallery strip images come from `/img/` at full size (the audit's main weight finding).
- A run of the agent eval (`npm run eval:agent`) with an API key, and a recorded Claude session that creates two brands in different categories from a cold prompt.
