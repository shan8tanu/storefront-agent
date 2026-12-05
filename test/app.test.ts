import { Client } from "@modelcontextprotocol/client";
import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import oonu from "./fixtures/brand.oonu.json";
import { Brand } from "../src/brand/schema";
import type { Env } from "../src/env";
import { claudeAppDomain, PRODUCT_CARD_URI, productCardData, productCardHtml } from "../src/mcp/app";
import { createMcpServer } from "../src/mcp/server";
import { urlsFor } from "../src/mcp/urls";
import type { StorefrontProduct } from "../src/shopify/storefront";

const ORIGIN = "https://storefront-agent.example";
const brand = Brand.parse({ ...structuredClone(oonu), id: "oonu", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" });
const money = (amount: string) => ({ amount, currencyCode: "INR" });
const product: StorefrontProduct = {
  id: "gid://shopify/Product/1",
  handle: "dhauladhar-crewneck",
  title: "Dhauladhar Crewneck",
  vendor: "Oonu",
  productType: "Sweater",
  tags: ["brand:oonu"],
  descriptionHtml: "<p>Warm.</p>",
  availableForSale: true,
  options: [
    { name: "Colour", optionValues: [{ name: "Oatmeal" }, { name: "Rust" }] },
    { name: "Size", optionValues: [{ name: "S" }, { name: "M" }] },
  ],
  images: { nodes: [{ url: "https://cdn.shopify.com/s/files/a.jpg?v=1", altText: null, width: 1024, height: 1024 }] },
  variants: {
    nodes: [
      {
        id: "gid://shopify/ProductVariant/11",
        title: "Oatmeal / S",
        sku: null,
        availableForSale: true,
        price: money("3499.0"),
        compareAtPrice: money("3999.0"),
        selectedOptions: [{ name: "Colour", value: "Oatmeal" }, { name: "Size", value: "S" }],
        image: { url: "https://cdn.shopify.com/s/files/oat.jpg", altText: null },
      },
      {
        id: "gid://shopify/ProductVariant/12",
        title: "Rust / M",
        sku: null,
        availableForSale: false,
        price: money("3499.0"),
        compareAtPrice: null,
        selectedOptions: [{ name: "Colour", value: "Rust" }, { name: "Size", value: "M" }],
        image: null,
      },
    ],
  },
};

describe("productCardData", () => {
  const card = productCardData(brand, product, urlsFor(ORIGIN), "Kullu wool + merino");
  it("carries what the card shows and nothing secret", () => {
    expect(card.brand.name).toBe("Oonu");
    expect(card.brand.palette.primary).toBe(brand.palette.primary);
    expect(card.product.subtitle).toBe("Kullu wool + merino");
    expect(card.product.options).toEqual([
      { name: "Colour", values: ["Oatmeal", "Rust"] },
      { name: "Size", values: ["S", "M"] },
    ]);
    expect(card.product.variants[0]).toMatchObject({ id: "11", price: "₹3,499", compareAt: "₹3,999", percentOff: 13, available: true });
    expect(card.product.variants[0].image).toContain("width=640");
    expect(card.product.variants[1]).not.toHaveProperty("compareAt");
    expect(card.links).toEqual({
      pdp: `${ORIGIN}/b/oonu/p/dhauladhar-crewneck`,
      style: `${ORIGIN}/b/oonu/style`,
      shop: `${ORIGIN}/b/oonu`,
    });
    expect(JSON.stringify(card)).not.toMatch(/token|secret|gid:\/\//i);
  });
  it("drops Shopify's placeholder Title option", () => {
    const single = { ...product, options: [{ name: "Title", optionValues: [{ name: "Default Title" }] }] };
    expect(productCardData(brand, single, urlsFor(ORIGIN)).product.options).toEqual([]);
  });
});

describe("card HTML", () => {
  const html = productCardHtml(ORIGIN);
  it("loads the MCP Apps client from this server, not a public CDN", () => {
    expect(html).toMatch(new RegExp(`import \\{ App \\} from "${ORIGIN}/assets/mcp-app\\.js\\?v=\\w+"`));
    expect(html).not.toMatch(/unpkg|jsdelivr/);
  });
  it("builds the DOM with textContent only and opens links through the host", () => {
    expect(html).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
    expect(html).toContain("app.openLink({ url: href })");
    expect(html).toContain('x.protocol === "https:"');
  });
});

describe("over MCP", () => {
  const env = { PUBLIC_BASE_URL: ORIGIN } as unknown as Env;
  const client = new Client({ name: "test", version: "1" });
  beforeAll(async () => {
    const [c, s] = InMemoryTransport.createLinkedPair();
    await createMcpServer(env, ORIGIN).connect(s);
    await client.connect(c);
  });
  afterAll(() => client.close());

  it("lists and serves the card as an MCP App resource with CSP and the Claude domain", async () => {
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toContain(PRODUCT_CARD_URI);
    const { contents } = await client.readResource({ uri: PRODUCT_CARD_URI });
    const item = contents[0] as unknown as { mimeType: string; text: string; _meta: { ui: { csp: { resourceDomains: string[] }; domain: string } } };
    expect(item.mimeType).toBe(RESOURCE_MIME_TYPE);
    expect(item.mimeType).toBe("text/html;profile=mcp-app");
    expect(item.text).toContain("<!doctype html>");
    expect(item._meta.ui.csp.resourceDomains).toEqual(expect.arrayContaining([ORIGIN, "https://cdn.shopify.com"]));
    expect(item._meta.ui.domain).toBe(await claudeAppDomain(`${ORIGIN}/mcp`));
    expect(item._meta.ui.domain).toMatch(/^[0-9a-f]{32}\.claudemcpcontent\.com$/);
  });

  it("links build_pdp and get_product to the card, and only those", async () => {
    const { tools } = await client.listTools();
    const withUi = tools.filter((t) => (t._meta as { ui?: { resourceUri?: string } } | undefined)?.ui?.resourceUri === PRODUCT_CARD_URI);
    expect(withUi.map((t) => t.name).sort()).toEqual(["build_pdp", "get_product"]);
    for (const t of withUi) expect((t._meta as Record<string, unknown>)["ui/resourceUri"]).toBe(PRODUCT_CARD_URI);
  });
});
