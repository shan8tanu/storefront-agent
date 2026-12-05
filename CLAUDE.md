# Storefront Agent: context for Claude Code

Read this first, then PLAN.md (the full spec: architecture, schema, tool specs, PDP design).
This file carries over decisions and verified facts from the planning conversation, plus phases 1–5 that were built with Cursor.

## What this is
An assignment for an AI builder role. Brief (verbatim intent): build an AI agent accessible via a hosted MCP (shareable link), connected to Shopify headless. Given a brief like "create a coffee brand", it researches what brands in the category look like, designs a design schema, designs a full PDP, and the PDP must support add to cart and checkout via Shopify. The reviewer only prompts in Claude with the connector added.

**Key design decision:** Claude is the agent. This server provides the tools and a playbook (MCP prompt + server instructions, Phase 7). The engine is category-agnostic; coffee is only test data. The demo must show 2+ different categories created purely by prompting.

The owner wants to understand everything built (they'll explain it in an interview): explain the reasoning behind non-obvious choices, briefly, as you go.

## Live
- Worker: https://storefront-agent.msc-test.workers.dev   (worker name `storefront-agent`; MCP endpoint: /mcp, authless by design)
- Sample brands: /b/kaapi-club/p/chikmagalur-chaos-blend · /b/thaila/p/campus-sling · /b/oonu/p/dhauladhar-crewneck · /b/aanch/p/jolokia-45 (+ /style for each, /b/<brand> shop). All four are locked (aanch since Prompt 3, after its packaging fix). The landing page at / lists every brand in `brands:index` (locked ones first, max 24).
- **Renamed from Brand Forge (Dec 5).** The old address https://brandforge.msc-test.workers.dev is now a redirect-only worker named `brandforge` (`legacy-redirect/`). Every path and query goes to the same place on the new host: 301 for GET/HEAD, 308 for other methods so POST /mcp keeps its body. Verified: old /b/... and /img/... links, and MCP initialize/tools/list through it. **Delete it after the assignment is submitted:** `npx wrangler delete --config legacy-redirect/wrangler.jsonc` (the old Shopify secrets are still attached to it until then).
- Old resource names kept on purpose (renaming storage risks data loss): R2 bucket `brandforge-images`, KV namespace id `26d9384164c4428e99699c955840274f` (binding `BRANDS`), local folder `C:\Users\shant\Downloads\brandforge`.
- Stored absolute URLs (21 image URLs in the 4 `pdp:*` keys) were rewritten to the new host with `node scripts/migrate-base-url.mjs` (dry run by default, `--apply` to write; it writes KV directly, so locked brands too). Brand records, `brands:index` and R2 held no absolute URLs: image URLs are built from `PUBLIC_BASE_URL` at read time.
- Test brand removed: KV `brand:test`, its PDP config and the `brands:index` entry are deleted. Both Shopify products (`monsoon-malabar-medium-roast`, `monsoon-malabar-medium-roast-1`) are ARCHIVED.
- GitHub: https://github.com/shan8tanu/storefront-agent (PUBLIC since Dec 5; branch main; linked from the landing page via `REPO_URL`). Remote is HTTPS; this machine has no GitHub SSH key, so push with `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push`.
- Shopify dev store: msc-test-sj.myshopify.com (currency INR, Bogus Gateway on: card number 1 = success)
- **Manual step (owner):** in Claude, remove the old "Msc-test MCP" connector and add https://storefront-agent.msc-test.workers.dev/mcp as "Storefront Agent". The old URL still works through the redirect, but don't rely on it.

## Status
| Phase | State |
|---|---|
| 0 Setup | Done, verified (token exchange, storefront read, cartCreate, real test order) |
| 1 MCP skeleton + deploy | Done, committed |
| 2 Shopify admin + create_product/get_product | Done, committed |
| 3 PDP + cart + checkout | Done, committed |
| 4 Brand system, 10 section types, style guide, 3 brands | Done, committed |
| 5 Image generation (Workers AI [FLUX.2 [klein] 9B](https://developers.cloudflare.com/workers-ai/models/flux-2-klein-9b/), R2, quota, set_product_images, icon enum) | Done, deployed, committed |
| 6 research_brands | Done, deployed, verified (gullylabs / justpour / bluetokai; localhost rejected) |
| 7 Playbook, variant images, README | Done, deployed. Playbook on /mcp; Oonu and Thaila colour swap verified in the browser. Cold Claude run + recorded demo still open |
| Review fixes (8 findings) | Done, deployed, verified (see "Code review findings") |
| Next 1: Rename to Storefront Agent | Done, deployed, verified: new worker + 3 secrets, KV URLs migrated, 4 PDPs and style guides 200, 145/145 PDP images 200, add to cart + checkout opens (en-in, headless channel), /mcp ping + tools/list (15 tools), old-host redirects |
| Next 2: Agent modes (autopilot + guided) | Done, deployed, verified on live /mcp: instructions mention both modes; brand_playbook() has step 0 + G1–G6 + autopilot lines, (guided) has G1–G6 and no step 0, (autopilot) has no checkpoints, (turbo) errors; launch_brand has `mode` (default ask); create_brand/update_brand accept optional `mode`. 50 tests incl. in-memory MCP round trips. Not yet tried in a real Claude chat (owner's manual test) |
| Next 3: Landing page, decision trail, self-check, copy quality | Done, deployed, verified: landing page at 375 and desktop; style guides show "Why this brand"; generate_image returns a 512x512 JPEG block (~26 KB); sticky bar only after 300px AND buttons out of view (real wheel scrolls at 375); no em dashes on any rendered page; lint clean on all 4 brands, PDPs and products; Aanch packshot + lifestyle + flatlay regenerated with the real wordmark and locked. 74 tests. copy_warnings not seen live on a dirty input (all brands are locked; covered by unit tests) |
| Next 4: review_page + logo-referenced packaging | Done, deployed, verified: review_page on all 4 PDPs x desktop/mobile (6-9 s browser time each, 3 JPEGs 20-125 KB; Kaapi Club has 8 and Aanch 9 sections, everything else clean); logo PNG rendered and two Aanch packshots with use_logo_reference show the real logo (test images left in R2, not on the product). 87 tests |
| Trim showcase pages | Kaapi Club 8 to 7 sections (gallery strip removed), Aanch 9 to 7 (gallery strip and comparison removed); both re-locked |
| Next 5: MCP Apps product card | Done, deployed, verified with a minimal MCP Apps host in the browser (real resource + real get_product result, official App client): renders with brand colours and font, chips swap price and image, both buttons send ui/open-link (product page with ?variant=). Not seen inside Claude itself (custom-connector UI depends on the org); text fallback unchanged. 93 tests |
| Next 6: Audit and eval scripts | Done. `npm run audit`: 4 of 4 pages pass (sections counted as rendered); finding: /img/ section images are full size (~1 MB each). `npm run eval:agent` built and checked (`--dry-run` reaches /mcp and finds the archive credentials) but NOT run: no ANTHROPIC_API_KEY here, and the archive path is untested. New read-only `get_pdp` tool. 97 tests |
| Repo cleanup (Dec 5) | Prompt files removed (NEXT_PROMPTS.md, PLAN.md section 11; still in git history); owner checklist moved to Open below; stale samples/ removed (test fixture now test/fixtures/brand.oonu.json); .cursor/ untracked; dead PLAYBOOK constant removed; PLAN.md layout, AGENTS.md, README Next refreshed; finished backlog and review sections condensed into "Open" and "Security review" |
| Landing instructions, rationale backfill, voice samples (Dec 5) | Connector path is now Customize > Connectors > Add > Custom > Web (landing page, README, PLAN, CLAUDE). All 4 showcase brands have a rationale (landscape from their stored references, the gap, 3 names with the chosen one; Thaila and Oonu say their read is narrow, with one reference each) and 3 sample lines each, at most one slogan. No copy_warnings; brands re-locked; style guides show the full "Why this brand" |

## Commands (Windows, PowerShell; repo at C:\Users\shant\Downloads\brandforge)
- `npm run dev` (wrangler dev; KV, R2 and AI bindings are `remote: true` → local runs read/write PRODUCTION storage)
- `npm test` (vitest) · `npm run typecheck` · `npm run deploy` (runs tests first)
- Showcase brands are locked: `node scripts/lock-brands.mjs [--unlock] kaapi-club thaila oonu aanch` before editing them over MCP. `npm run audit` checks every brand (writes evals/audit.md).
- Secrets: `"value" | npx wrangler secret put NAME` (piping avoids PowerShell prompt issues). Set on `storefront-agent`: SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET, SHOPIFY_STOREFRONT_TOKEN. Secrets don't carry over when a worker is renamed. Non-secrets are `vars` in wrangler.jsonc.
- Test tools: `npx @modelcontextprotocol/inspector` (web UI) or CLI mode. PowerShell 5.1 mangles quoted JSON args: put the arguments in a JSON file and run `node scripts/mcp-from-json.mjs <tool> <file.json>`.
- Never print or commit `.dev.vars`.

## Verified facts and gotchas (don't re-derive)
- **MCP SDK v2**: `McpServer` from `@modelcontextprotocol/server` 2.4.0 + `agents` 0.35.0 `createMcpHandler`, fresh server per request, zod v4. Do NOT add `@modelcontextprotocol/sdk` (v1).
- **Shopify Admin auth**: Dev Dashboard app + client credentials grant (legacy admin custom apps can't be created since Jan 2026). Token lasts ~24h, cached in KV `shopify:admin_token`. Scopes: write_products, write_publications, write_files (write implies read).
- API version 2026-10 works. Headless publication id is in `SHOPIFY_PUBLICATION_ID` var. `Publication.name` is deprecated; use `catalog.title`.
- **Storefront search needs quoted values**: `tag:"brand:<id>"` or `vendor:"Name"`. Unquoted `tag:brand:x` returns nothing.
- **Checkout**: dev stores can't remove their password. Always append `channel=headless-storefronts` to checkoutUrl (verified: avoids the password page). After an order, Shopify's "Continue shopping" goes to the password-protected Online Store — documented in README; not fixable on a dev store.
- **Checkout locale**: Storefront cart + product queries use `@inContext(country: IN, language: EN)` and cartCreate sets `buyerIdentity.countryCode: IN` (verified: checkout URL `/en-in`, ₹ prices, English UI).
- **Workers AI**: account upgraded to **Workers Paid** (Dec 5), so generation is no longer capped by the 10k-neuron free allowance. fal.ai (`IMAGE_PROVIDER=fal` + `FAL_KEY`, [FLUX.2 [pro]](https://fal.ai/models/fal-ai/flux-2-pro)) remains an optional quality upgrade. One brand needs ~8–12 images.
- Cost guard: 40 images/brand/day, 150/day total (KV counters). Reference images are restricted to own /img/ URLs and cdn.shopify.com (SSRF guard) — keep that pattern for any URL-fetching tool.
- Icons in benefits/trustPoints are a named enum (src/render/icons.ts), never emoji.
- Contrast check: text/bg and onPrimary/primary must be >= 4.5:1 (create_brand rejects otherwise).
- **Playbook modes**: steps live once in `STEPS` (src/mcp/playbook.ts), each with optional `guided` (G1–G6) and `autopilot` lines; `playbookFor(mode?)` renders all three doors. Edit the steps there, never a copy. `Brand.mode` is optional and settable via create_brand/update_brand (unlike `locked`).
- **Copy lint** (`src/brand/lint.ts`): tools return `copy_warnings` (never block). It skips design tokens, imagery, voice do/don't, references and rationale. `update_product` exists so product copy can be fixed.
- **set_product_images**: images already on the product are matched by file name (`/img/<uuid>.jpg` and its CDN copy share it) and kept; the gallery is then reordered with `productReorderMedia` (async job, takes a few seconds). Media still processing have no URL yet, so passing them right after upload re-uploads them (harmless, same image).
- **Landing page repo link** comes from `REPO_URL` in wrangler.jsonc `vars` (hidden when empty).
- vitest loads `src/render/cart.js` as text through `vitest.config.ts` (same as wrangler's Text rule), so render tests can import layout.
- Browser pane: when it's hidden or the app window isn't in view, the page renders no frames, so IntersectionObserver and scroll events don't fire from scripted scrollTo. Use real wheel scrolls with screenshots to test scroll behaviour.
- **Browser Run** (Cloudflare renamed Browser Rendering; docs under /browser-run/). Binding `"browser": { "binding": "BROWSER", "remote": true }`, type `BrowserRun`. Workers Paid: 200 concurrent browsers, 3 new per second, 60 s idle timeout; 10 browser hours/month included, then $0.09/h. `page.evaluate` only returns primitives, and the tsconfig has no DOM lib, so in-page code is JS strings returning JSON (src/review/review.ts). Guardrails `allowedDomains` limit what the browser loads. A Worker screenshotting its own workers.dev URL works.
- review_page hides `position: fixed` elements before capture: capturing beyond the viewport scrolls the page and the mobile sticky add-to-cart would otherwise be pinned over content in the screenshot.
- Right after `npm run deploy`, the first requests can still hit the previous version for a few seconds. Wait before verifying a change live.
- Logo PNG for references: `images/<brand>/logo-<hash>.png` (shows in list_images as kind "logo"), rendered via `env.BROWSER.quickAction("screenshot", { html, selector: "#logo", waitForSelector: html[data-fonts=ready] })`.
- **MCP Apps**: `@modelcontextprotocol/ext-apps` 2.x. Its `app-with-deps` bundle is imported as text (wrangler rule glob `**/app-with-deps` matches the import specifier) and served at `/assets/mcp-app.js`. vitest needs `test.server.deps.inline` for that package so the text transform applies. The browser tools can't see into an opaque-origin iframe: test the card with `sandbox="allow-scripts allow-same-origin"` (as Claude's proxy uses) and drive it from the parent.
- **Scripts**: `npm run audit` (scripts/audit.ts via tsx, no secrets: uses the public token the PDP ships in bf-config for the cart test) and `npm run eval:agent` (scripts/eval-agent.ts; Claude Opus 5.5, MCP connector beta `mcp-client-2025-11-20` with `mcp_servers` + `mcp_toolset`, web_search_20260209, refusal fallback `fallbacks: "default"`; resumes `pause_turn` by re-sending without a new user message). scripts/ is in the typecheck.
- Tests can drive the real MCP server: `InMemoryTransport.createLinkedPair()` + `Client` from `@modelcontextprotocol/client` 2.4.0 (devDependency, must match the server version); see test/playbook.test.ts.
- wrangler rule loads imports ending in `cart.js` as text: don't name another module cart.js.
- When wrangler asks "add binding on your behalf?", answer no (it created a duplicate R2 binding once).

## Principles (keep)
- Honesty: no invented reviews (designed empty state), no fake urgency, rating row hidden; brand content original — research extracts patterns, never copies names, logos or copy.
- Category-agnostic engine; tool descriptions use mixed-category examples.
- Tool descriptions are the agent's instructions: when to use, inputs, outputs, limits.
- Mobile-first, accessible, checked at 375px and 1280px.

## Open
- Owner's manual steps:
  1. In Claude: remove the old connector, then Customize > Connectors > Add > Custom > Web, paste https://storefront-agent.msc-test.workers.dev/mcp (no authentication), name it "Storefront Agent".
  2. Test both modes in new chats: "Help me create a skincare brand for men in their 20s" (should start guided) and "Just build me a premium tea brand, surprise me" (should run through). Check whether the MCP Apps product card shows.
  3. Second-account test: add the connector from a different Claude account and run one brief.
  4. Record the demo (3 to 5 minutes): brief, live run, checkout and order in Shopify admin, quick tour of the showcase brands.
  5. Send: landing page link, connector URL, repo (https://github.com/shan8tanu/storefront-agent, public), demo video, test card "1", and the note that "Continue shopping" lands on the dev store password page.
  6. After submission: delete the legacy redirect worker (`npx wrangler delete --config legacy-redirect/wrangler.jsonc`); rotate the Shopify client secret.
- Not yet run: `npm run eval:agent` (needs ANTHROPIC_API_KEY); its archive step is untested.
- Audit finding left open on purpose: PDP section images are served from /img/ at full size (about 1 MB each). Fix: resized variants via the IMAGE_TRANSFORMS binding plus a srcset in the section templates.

## Working style with the owner
- Plan briefly, then do; commit after each working step with a clear message.
- After each phase: typecheck, deploy, test on the live URL, report what was verified and anything that differs from PLAN.md, and update PLAN.md if the design changed.

## Security review (Dec 5, all fixed)
- Product descriptions go through an allowlist HTML sanitiser (`src/render/sanitize-html.ts`) in create_product, update_product and at render.
- Every stored or fetched URL input is https-only (`httpsUrl` in schema.ts); generate_image references keep their own host allowlist.
- `Brand.locked` (not settable over MCP) makes showcase brands read-only; `getEditableBrand` guards every mutating tool.
- `/b/:brand` routes 404 early unless the param is a valid slug. KV read-modify-write races are documented in the README.
