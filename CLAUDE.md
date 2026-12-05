# Brand Forge — context for Claude Code

Read this first, then PLAN.md (the full spec: architecture, schema, tool specs, PDP design, phase prompts in section 11).
This file carries over decisions and verified facts from the planning conversation, plus phases 1–5 that were built with Cursor.

## What this is
An assignment for an AI builder role. Brief (verbatim intent): build an AI agent accessible via a hosted MCP (shareable link), connected to Shopify headless. Given a brief like "create a coffee brand", it researches what brands in the category look like, designs a design schema, designs a full PDP, and the PDP must support add to cart and checkout via Shopify. The reviewer only prompts in Claude with the connector added.

**Key design decision:** Claude is the agent. This server provides the tools and a playbook (MCP prompt + server instructions, Phase 7). The engine is category-agnostic; coffee is only test data. The demo must show 2+ different categories created purely by prompting.

The owner wants to understand everything built (they'll explain it in an interview): explain the reasoning behind non-obvious choices, briefly, as you go.

## Live
- Worker: https://brandforge.msc-test.workers.dev   (MCP endpoint: /mcp, authless by design)
- Sample brands: /b/kaapi-club/p/chikmagalur-chaos-blend · /b/thaila/p/campus-sling · /b/oonu/p/dhauladhar-crewneck (+ /style for each, /b/<brand> shop)
- Test brand: /b/test/p/monsoon-malabar-medium-roast-1 (internal; uses Kaapi stand-in images)
- Shopify dev store: msc-test-sj.myshopify.com (currency INR, Bogus Gateway on: card number 1 = success)
- Connector already added in the owner's Claude as "Msc-test MCP" (rename to Brand Forge optional)

## Status
| Phase | State |
|---|---|
| 0 Setup | Done, verified (token exchange, storefront read, cartCreate, real test order) |
| 1 MCP skeleton + deploy | Done, committed |
| 2 Shopify admin + create_product/get_product | Done, committed |
| 3 PDP + cart + checkout | Done, committed |
| 4 Brand system, 10 section types, style guide, 3 brands | Done, committed |
| 5 Image generation (Workers AI FLUX.2 klein 9B, R2, quota, set_product_images, icon enum) | Done + deployed; sample brand images live; commit with remaining Phase 5 files when ready |
| 6 research_brands | Done, deployed, verified (gullylabs / justpour / bluetokai; localhost rejected) |
| 7 Playbook prompt, instructions, E2E in Claude, README, demo | **Next** (PLAN.md Prompt 7 + backlog below) |

## Commands (Windows, PowerShell; repo at C:\Users\shant\Downloads\brandforge)
- `npm run dev` (wrangler dev; KV, R2 and AI bindings are `remote: true` → local runs read/write PRODUCTION storage)
- `npm run typecheck` · `npm run deploy`
- Secrets: `"value" | npx wrangler secret put NAME` (piping avoids PowerShell prompt issues). Set in prod: SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET, SHOPIFY_STOREFRONT_TOKEN. Non-secrets are `vars` in wrangler.jsonc.
- Test tools: `npx @modelcontextprotocol/inspector` (web UI) or CLI mode. PowerShell 5.1 mangles quoted JSON args: put inputs in samples/*.json files.
- Never print or commit `.dev.vars`.

## Verified facts and gotchas (don't re-derive)
- **MCP SDK v2**: `McpServer` from `@modelcontextprotocol/server` 2.4.0 + `agents` 0.35.0 `createMcpHandler`, fresh server per request, zod v4. Do NOT add `@modelcontextprotocol/sdk` (v1).
- **Shopify Admin auth**: Dev Dashboard app + client credentials grant (legacy admin custom apps can't be created since Jan 2026). Token lasts ~24h, cached in KV `shopify:admin_token`. Scopes: write_products, write_publications, write_files (write implies read).
- API version 2026-10 works. Headless publication id is in `SHOPIFY_PUBLICATION_ID` var. `Publication.name` is deprecated; use `catalog.title`.
- **Storefront search needs quoted values**: `tag:"brand:<id>"` or `vendor:"Name"`. Unquoted `tag:brand:x` returns nothing.
- **Checkout**: dev stores can't remove their password. Always append `channel=headless-storefronts` to checkoutUrl (verified: avoids the password page). After an order, Shopify's "Continue shopping" goes to the password-protected Online Store — known limitation, document it in README; not fixable on a dev store.
- **Checkout locale**: Storefront cart + product queries use `@inContext(country: IN, language: EN)` and cartCreate sets `buyerIdentity.countryCode: IN` (verified: checkout URL `/en-in`, ₹ prices, English UI).
- **Workers AI**: account upgraded to **Workers Paid** (Dec 5), so generation is no longer capped by the 10k-neuron free allowance. fal.ai (`IMAGE_PROVIDER=fal` + `FAL_KEY`, FLUX.2 pro) remains an optional quality upgrade. One brand needs ~8–12 images.
- Cost guard: 40 images/brand/day, 150/day total (KV counters). Reference images are restricted to own /img/ URLs and cdn.shopify.com (SSRF guard) — keep that pattern for any URL-fetching tool.
- Icons in benefits/trustPoints are a named enum (src/render/icons.ts), never emoji.
- Contrast check: text/bg and onPrimary/primary must be >= 4.5:1 (create_brand rejects otherwise).
- wrangler rule loads imports ending in `cart.js` as text: don't name another module cart.js.
- When wrangler asks "add binding on your behalf?", answer no (it created a duplicate R2 binding once).

## Principles (keep)
- Honesty: no invented reviews (designed empty state), no fake urgency, rating row hidden; brand content original — research extracts patterns, never copies names, logos or copy.
- Category-agnostic engine; tool descriptions use mixed-category examples.
- Tool descriptions are the agent's instructions: when to use, inputs, outputs, limits.
- Mobile-first, accessible, checked at 375px and 1280px.

## Backlog (from reviews; do alongside Phase 6/7)
1. ~~**@inContext(country: IN, language: EN)**~~ Done (commit `Checkout locale: inContext IN/EN`).
2. **Variant ↔ image mismatch**: Oonu's default variant is Oatmeal but the main image is a rust sweater. Either generate one packshot per colour and attach to variants (productVariantAppendMedia), so selecting a colour swaps the image, or make the default variant match the main image. Teach the playbook to do this for colour options.
3. label_text printed the brand name twice on Thaila's bag (flap and strap): ask for it "once, small".
4. Playbook rule: benefits section must not repeat the trust points (Kaapi Club repeats two).
5. Test brand: regenerate its images (quota no longer an issue), or delete it (KV brand, pdp config, brands:index) and archive its Shopify products. Two test products exist (`monsoon-malabar-medium-roast` and `-1`).
6. README (PLAN.md section 10) incl. known limitations: continue-shopping password page, one store, authless endpoint, Workers AI quota.
7. Demo: record a run in Claude creating 2 brands in different categories end to end (research → brand → images → products → PDP → checkout).

## Working style with the owner
- Plan briefly, then do; commit after each working step with a clear message.
- After each phase: typecheck, deploy, test on the live URL, report what was verified and anything that differs from PLAN.md, and update PLAN.md if the design changed.
