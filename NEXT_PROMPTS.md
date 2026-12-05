# Next prompts (run in order, one Claude Code session or message each)

> **Status (Dec 5): all six prompts are done, deployed and pushed.** Each prompt has a status line below with what was delivered and where it differs from the text. The prompt text is kept as written. Still open are the owner's manual steps at the end.

Each prompt assumes you have read CLAUDE.md and PLAN.md. After every prompt: npm test, typecheck, deploy, verify on the live URL, update the CLAUDE.md status table, commit with the given message, and report what you verified. Writing rules for anything user-facing (pages, copy, README): no em dashes, plain specific sentences, no marketing tone.

---

## Prompt 1: Rename to "Storefront Agent"

Rename the project from "Brand Forge" / "brandforge" to "Storefront Agent" / "storefront-agent" everywhere, and move it to a new workers.dev address without breaking anything.

1. Code and docs: replace every user-visible and internal name: MCP server name ("storefront-agent"), server instructions, playbook text, page titles and footers, landing page, README, PLAN.md, CLAUDE.md, AGENTS.md, this file, package.json name, comments. Keep the R2 bucket (brandforge-images) and the KV namespace as they are; renaming storage isn't needed and risks data loss. Note the old resource names in CLAUDE.md.
2. wrangler.jsonc: name "storefront-agent", PUBLIC_BASE_URL https://storefront-agent.msc-test.workers.dev. Deploy, then set the 3 secrets on the new worker (they don't carry over) with `"value" | npx wrangler secret put NAME`, reading values from .dev.vars without printing them.
3. scripts/migrate-base-url.mjs: rewrite every stored absolute URL from https://brandforge.msc-test.workers.dev to https://storefront-agent.msc-test.workers.dev in KV (brand:*, pdp:*, and any other key holding URLs). Dry-run first and print what would change, then run it. The script may write locked brands directly.
4. Old address: in a separate folder legacy-redirect/, a tiny worker named "brandforge" that 301-redirects every path to the same path on the new host (so /mcp, /img/*, /b/* keep working). Deploy it.
5. Verify on the new URL: home, all 4 PDPs, style guides, images load, add to cart and checkout opens, /mcp ping and tools/list. Verify an old /b/... link and an old /img/... link redirect.
6. CLAUDE.md: new URLs, the redirect worker (delete it after the assignment is submitted), and the manual step: re-add the connector in Claude as "Storefront Agent".
Commit: "Rename to Storefront Agent".

> **Status: done** (`3a5972c`). Verified on the new URL: home, 4 PDPs, style guides, all images, add to cart and checkout, /mcp ping and tools/list, and old /b/ and /img/ links redirecting. Differences: the redirect worker returns 308 (not 301) for non-GET requests, so POST /mcp keeps its body. The "Brand Forge" mentions inside this prompt's own text were left as written.

---

## Prompt 2: Two agent modes (autopilot and guided)

1. src/mcp/playbook.ts: one shared playbook with mode-specific checkpoint text.
   - Step 0 (both modes): decide the mode from the user's intent. Clear autopilot signals ("just build", "surprise me", "do it all", "end to end", "on autopilot") or clear guided signals ("help me", "let's", "work with me", "together", "guided", "I have some ideas") are used without asking. Otherwise ask exactly one short question offering both, and wait.
   - Guided checkpoints. At each one STOP, show what you have, ask one short question, wait for the reply before the next tool call:
     G1 brief: 2 to 3 questions max (audience, price point, vibe or references to like or avoid) in one message.
     G2 after research_brands: landscape in up to 5 bullets, 2 to 3 positioning options, 3 name options with your pick.
     G3 after create_brand: style guide link; approve or name changes (apply via update_brand).
     G4 before create_product: products, options and prices in a short table; approve or edit.
     G5 after the FIRST packshot only: show it; "is this the look?" before generating the rest.
     G6 before build_pdp: planned sections, one line each; add or drop.
   - Autopilot: no checkpoints; state assumptions in one line at the start; finish with links and a 3-line summary of decisions.
   - Both: the user can switch at any time ("just finish it" switches to autopilot for the remaining steps; "wait, let me choose" switches to guided from the next checkpoint). Offer choices where possible.
2. brand_playbook tool: optional `mode` input (autopilot | guided). Without it, return the full playbook including step 0; with it, return that mode's flow.
3. launch_brand prompt: `mode` argument (autopilot | guided | ask, default ask).
4. Server instructions: one line saying both modes exist and the user can switch.
5. Optional `mode` field on Brand (create_brand accepts it, never required) so a later chat on the same brand keeps the style.
6. Tests for brand_playbook per mode and the schema field. README: "Two modes" with an example prompt each.
Commit: "Agent modes: autopilot and guided".

> **Status: done** (`476128c`). Verified on live /mcp: brand_playbook with no mode, guided and autopilot; launch_brand mode; Brand.mode on create/update. Not yet tried in a real Claude chat (manual step 2 below).

---

## Prompt 3: Quality and presentation

1. Landing page at GET /, plain and understated, like a well-made project page, not a marketing site:
   - Top: "Storefront Agent" as plain text, one factual sentence ("An MCP server that lets Claude design a brand and publish a Shopify product page you can buy from."), and the connector URL in a monospace box with a Copy button. No headline, tagline, hero image or call-to-action buttons.
   - Brands: a simple grid, one card per brand in brands:index: first product image, name, category, and three text links (Product page, Style guide, Shop). Brand colours appear only in the brand's own image, not in the card chrome.
   - Example prompts: 4 (2 autopilot, 2 guided) as plain text, each with a small Copy button.
   - Built with: a short plain list (MCP server on Cloudflare Workers; Shopify Admin API to create products and Storefront API for the cart; Shopify-hosted checkout; FLUX.2 image generation ([FLUX.2 [klein] 9B](https://developers.cloudflare.com/workers-ai/models/flux-2-klein-9b/) on Workers AI); safety: sanitised HTML, https-only URLs, locked showcase brands, daily image limits) and a link to the GitHub repo.
   - Style: system font stack, black on white, at most one accent colour, left-aligned, simple 1px borders, generous whitespace. No emoji, icon circles, gradients, shadows, animations or "AI-powered" wording. Mobile-first, no external JS.
2. Decision trail: optional Brand.rationale { landscape: string[] (max 5), gap: string, nameOptions: { name, why }[] (max 3), chosen: string, why: string }. create_brand and update_brand accept it; the playbook tells Claude to fill it from research and positioning. The style guide gets a "Why this brand" section near the top (landscape, the gap, name options with the chosen one marked) plus the existing references.
3. Visual self-check: generate_image also returns the image as an MCP image content block (downscaled JPEG about 512px wide, under about 150 KB, using a Workers-compatible method such as the Cloudflare Images binding) next to the JSON. Playbook: after each packshot, look at it; if the label text is wrong or misspelled, or doesn't match the brand's wordmark style, regenerate once with a more specific subject (describe the wordmark: font style, case, colour, logo mark).
4. Parallel images: playbook step 6: after the packshot is checked (or approved in guided mode), request the lifestyle, detail and flatlay images in parallel in a single turn.
5. Mobile sticky add-to-cart: show only after the user has scrolled at least about 300px AND the main Add to cart button is out of view.
6. Less AI-looking output:
   - Playbook "Writing rules": no em dashes; banned phrases (elevate, crafted, curated, journey, seamless, unlock, delve, testament, tapestry, symphony, bespoke, meticulous, indulge, "not just", "more than just", "whether you're", "look no further", "say goodbye to", "hits different", "worth every", "the perfect blend"); at most one slogan-style line per page; plain, specific sentences with concrete facts; vary list lengths (2 to 6 steps, 3 to 5 benefits) and don't repeat the same count across sections; headings are plain labels or specific statements, not puns or "X, answered".
   - Playbook "Layout": 5 to 7 sections in an order that fits the brand; skip sections that don't add something specific.
   - Copy lint (src/brand/lint.ts): scan user-facing text in create_brand, update_brand, create_product, build_pdp and update_pdp for em or en dashes used as punctuation, banned phrases (case-insensitive) and exclamation marks. Don't block: return `copy_warnings` with each hit and its location; the playbook tells Claude to fix them with the update tools before finishing. Unit tests.
   - Image prompts: realism cues (natural daylight, lived-in Indian homes, streets and desks, handheld or candid framing for lifestyle, slight imperfections, believable props, varied backgrounds across shots). No "dramatic studio lighting" unless the brand's imagery asks for it.
   - Remove em dashes from all hardcoded template strings (e.g. the reviews empty state).
   - Run the lint over all existing brands: unlock each, fix warnings via the update tools, re-lock.
7. Fix Aanch packaging: unlock aanch, regenerate the packshot and any variant images with a subject that describes the actual wordmark (lowercase rounded sans "aanch", red flame mark with an orange dot), set them on the product, re-lock. Make sure aanch is locked as a showcase brand.
8. README: landing page link, decision trail, self-check and copy lint in the features list.
Commit: "Landing page, decision trail, self-check, copy quality".

> **Status: done** (`9455841`). Additions beyond the text: an `update_product` tool (without it, copy warnings from create_product could not be fixed), and a fix to `set_product_images`, which used to drop images re-passed in replace mode. Aanch: lifestyle and flatlay were also regenerated, because they carried the old label. The showcase brands were made before `rationale` existed, so their style guides show the references but no decision trail.

---

## Prompt 4: Agent reviews its own page (tier 2)

First check the current Cloudflare Browser Rendering docs (Workers binding, @cloudflare/puppeteer or the REST API, limits on Workers Paid) and tell me the approach before building.
1. Tool review_page(brand_id, handle, viewport = desktop | mobile): renders the live PDP with Browser Rendering, returns a screenshot (JPEG, about 1200px tall slices if the page is long, max 3 images) as image content plus a short JSON of measurable checks: console errors, broken images, horizontal overflow at 375px, contrast warnings, copy_warnings from the lint.
2. Playbook: after build_pdp, call review_page for desktop and mobile, fix what's wrong with update_pdp / update_brand / set_product_images (max 2 rounds), then finish.
3. Logo-consistent packaging: helper that renders the brand's logo SVG to PNG (Browser Rendering screenshot of the SVG on a transparent page) and stores it in R2; generate_image gains `use_logo_reference: boolean` that adds it to the reference images for packshots.
4. Rate-limit review_page (e.g. 60 per day) with the existing KV counter pattern.
Commit: "review_page and logo-referenced packaging".

> **Status: done** (`1a76a8e`). Cloudflare renamed Browser Rendering to Browser Run. Verified review_page on all 4 PDPs at both viewports, and two Aanch packshots with the logo reference. Differences: contrast warnings come from the brand palette (the colour pairs the templates use), not from measuring each element; the logo is rendered on white, not transparent, because reference images are converted to JPEG, which has no alpha.

---

## Prompt 5: MCP Apps (product page inside the Claude chat)

First read the current MCP Apps specification and Claude's documentation on MCP Apps support for remote custom connectors (how UI resources are declared, which tools can attach UI, sandbox and CSP rules, size limits, what works with a stateless server via createMcpHandler, and whether @modelcontextprotocol/server 2.4.0 and agents 0.35.0 support it). Report what is supported before building.
Then, if supported:
1. A UI resource that renders a compact, interactive product card: packshot gallery, name, price, variant chips, and buttons "Open product page" and "Open style guide" (links open in a new tab). Data comes from the tool result; no secrets in the UI.
2. Attach it to build_pdp and get_product results so the finished product appears inside the chat.
3. Keep plain-text results for clients without MCP Apps support.
4. README: a screenshot or short description, and a note on fallback behaviour.
Commit: "MCP Apps product card".

> **Status: done** (`b1ee80a`). Supported: MCP Apps is a stable extension; `@modelcontextprotocol/ext-apps` 2.x matches the server SDK and works stateless. Verified with a minimal MCP Apps host in the browser, using the real resource, the real tool result and the official App client. Not seen inside Claude: Claude's docs say UI in custom connectors is not enabled in every organization.

---

## Prompt 6: Evals

1. scripts/audit.mjs (`npm run audit`): deterministic scorecard for every brand in brands:index, no LLM needed: PDP returns 200; cart creation via Storefront API returns a checkoutUrl; contrast passes; copy_warnings count; section count within 5 to 7; at least 5 product images; variant images present when a Colour option exists; no em dashes on the rendered page; no images from hosts other than our own and cdn.shopify.com; page weight. Output a markdown table to evals/audit.md.
2. Optional agent eval (only if ANTHROPIC_API_KEY is set; never required): scripts/eval-agent.mjs runs 3 briefs in different categories through the Claude API with our MCP server connected (MCP connector), in autopilot, then runs the audit on the new brands and records tool-call counts, errors, duration and image count to evals/runs/<date>.md. Brands created by evals get a `brand:eval` tag and are archived after the run.
3. README: "Quality checks" section with the latest audit table.
Commit: "Audit and eval scripts".

> **Status: done** (`5acd123`). The scripts are TypeScript (`scripts/audit.ts`, `scripts/eval-agent.ts`, run with tsx), not .mjs, so they can reuse the server's lint and contrast code. The audit passes 4 of 4. The agent eval is built and its `--dry-run` passes, but it has not been run (no ANTHROPIC_API_KEY here). A read-only `get_pdp` tool was added for the audit. Audit finding left open: section images from /img/ are full size (about 1 MB each).

---

## After the prompts (manual, by the owner)

1. In Claude: remove the old connector, add https://storefront-agent.msc-test.workers.dev/mcp as "Storefront Agent".
2. Test both modes in new chats: "Help me create a skincare brand for men in their 20s" (should start guided) and "Just build me a premium tea brand, surprise me" (should run through).
3. Second-account test: add the connector from a different Claude account and run one brief.
4. Record the demo (3 to 5 minutes): brief, live run, checkout and order in Shopify admin, quick tour of the showcase brands.
5. ~~Push to GitHub, make the repo visible to the reviewer~~ (done: https://github.com/shan8tanu/storefront-agent, public, linked from the landing page), and send: landing page link, connector URL, repo, demo video, test card "1", and the note about "Continue shopping" landing on the dev store password page.
6. After submission: delete the legacy redirect worker; rotate the Shopify client secret.
