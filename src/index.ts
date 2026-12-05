import { Hono } from "hono";
import { createMcpHandler } from "agents/mcp/server";
import { slug } from "./brand/schema";
import { getBrand, getPdp } from "./brand/store";
import type { Env } from "./env";
import { serveImage } from "./images/store";
import { createMcpServer } from "./mcp/server";
import { cartJsResponse } from "./render/assets";
import { renderFavicon } from "./render/favicon";
import { shopifyImage } from "./render/html";
import { renderNeutralPage, renderNotFound } from "./render/layout";
import { renderPdp } from "./render/pdp";
import { renderShop } from "./render/shop";
import { renderStyleGuide } from "./render/styleguide";
import { getProductByHandle, productsForBrand } from "./shopify/storefront";

const app = new Hono<{ Bindings: Env }>();

const brandNotFound = () =>
  renderNeutralPage("Brand not found", "There's no brand at this address. Check the link and try again.");

/** Brand ids are slugs. Reject anything else before it reaches KV or a Storefront search query. */
const isBrandId = (id: string) => slug.safeParse(id).success;

app.get("/", (c) => {
  const mcpUrl = new URL("/mcp", c.req.url).toString();
  return c.html(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Storefront Agent</title>
  <style>
    body { font: 16px/1.6 system-ui, sans-serif; max-width: 40rem; margin: 4rem auto; padding: 0 1.25rem; color: #1a1a1a; }
    code { background: #f2f2f2; padding: 0.15em 0.4em; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>Storefront Agent</h1>
  <p>An MCP server that lets Claude act as a brand-building agent: research a category, invent a brand and its design system, create products in Shopify, and publish a shoppable product page.</p>
  <p>MCP endpoint (Streamable HTTP, no auth): <code>${mcpUrl}</code></p>
</body>
</html>`);
});

app.get("/assets/cart.js", (c) => cartJsResponse(c.req.query("v")));

app.get("/img/*", (c) => serveImage(c.env, decodeURIComponent(c.req.path.slice("/img/".length))));

app.get("/b/:brand/favicon.svg", async (c) => {
  if (!isBrandId(c.req.param("brand"))) return c.notFound();
  const brand = await getBrand(c.env, c.req.param("brand"));
  if (!brand) return c.notFound();
  return c.body(renderFavicon(brand), 200, {
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Cache-Control": "public, max-age=3600",
  });
});

app.get("/b/:brand/style", async (c) => {
  if (!isBrandId(c.req.param("brand"))) return c.html(brandNotFound(), 404);
  const brand = await getBrand(c.env, c.req.param("brand"));
  if (!brand) return c.html(brandNotFound(), 404);
  return c.html(renderStyleGuide(c.env, brand));
});

app.get("/b/:brand", async (c) => {
  if (!isBrandId(c.req.param("brand"))) return c.html(brandNotFound(), 404);
  const brand = await getBrand(c.env, c.req.param("brand"));
  if (!brand) return c.html(brandNotFound(), 404);
  const products = await productsForBrand(c.env, brand.id, 24);
  return c.html(renderShop(c.env, brand, products));
});

app.get("/b/:brand/p/:handle", async (c) => {
  const brandId = c.req.param("brand");
  const handle = c.req.param("handle");
  if (!isBrandId(brandId)) return c.html(brandNotFound(), 404);
  // Valid slug: safe to look up brand, product and siblings in parallel (a missing brand still 404s below).
  const [brand, product, pdp, siblings] = await Promise.all([
    getBrand(c.env, brandId),
    getProductByHandle(c.env, handle),
    getPdp(c.env, brandId, handle),
    productsForBrand(c.env, brandId, 9).catch(() => []),
  ]);
  if (!brand) return c.html(brandNotFound(), 404);

  const related = siblings.filter((p) => p.handle !== handle);
  if (!product || !product.tags.includes(`brand:${brand.id}`)) {
    const more = related.slice(0, 4).map((p) => ({
      href: `/b/${encodeURIComponent(brand.id)}/p/${encodeURIComponent(p.handle)}`,
      title: p.title,
      image: p.featuredImage ? shopifyImage(p.featuredImage.url, 400) : undefined,
    }));
    return c.html(renderNotFound(c.env, brand, "That product isn't available. It may have sold out or moved.", more), 404);
  }

  return c.html(renderPdp({ env: c.env, brand, product, pdp, related, requestedVariant: c.req.query("variant") }));
});

app.onError((err, c) => {
  console.error(JSON.stringify({ message: "request failed", path: c.req.path, error: String(err) }));
  return c.html(renderNeutralPage("Something went wrong", "We couldn't load this page right now. Please try again in a moment."), 502);
});

app.all("/mcp", (c) => {
  const handler = createMcpHandler(() => createMcpServer(c.env, new URL(c.req.url).origin));
  return handler(c.req.raw, c.env, c.executionCtx as ExecutionContext);
});

export default app;
