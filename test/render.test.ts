import { describe, expect, it } from "vitest";
import oonu from "./fixtures/brand.oonu.json";
import { Brand, BrandFields, BrandPatch } from "../src/brand/schema";
import type { Env } from "../src/env";
import { buildPrompt, IMAGE_KINDS } from "../src/images/prompts";
import { EXAMPLE_PROMPTS, renderHome } from "../src/render/home";
import { renderStyleGuide } from "../src/render/styleguide";

const env = {
  PUBLIC_BASE_URL: "https://storefront-agent.example",
  SHOPIFY_STORE_DOMAIN: "example.myshopify.com",
  SHOPIFY_STOREFRONT_TOKEN: "public-test-token",
  SHOPIFY_API_VERSION: "2026-10",
} as unknown as Env;
const fields = () => structuredClone(oonu) as Record<string, any>;
const rationale = {
  landscape: ["Most wool brands sell to the cold north", "Prices cluster at ₹2,500–₹4,000"],
  gap: "Hand-knitted sweaters with the knitter named, at a fair price.",
  nameOptions: [
    { name: "Oonu", why: "Pahari for wool; short and warm" },
    { name: "Kullu Knits", why: "Clear but generic" },
    { name: "Dhaaga", why: "Means thread; used widely" },
  ],
  chosen: "Oonu",
  why: "Short, local and easy to say.",
};
const brand = (extra: Record<string, unknown> = {}) =>
  Brand.parse({ ...fields(), ...extra, id: "oonu", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" });

describe("Brand.rationale", () => {
  it("is optional and validated", () => {
    expect(BrandFields.safeParse(fields()).success).toBe(true);
    expect(BrandFields.parse({ ...fields(), rationale }).rationale?.chosen).toBe("Oonu");
    expect(BrandFields.safeParse({ ...fields(), rationale: { ...rationale, landscape: Array(6).fill("x") } }).success).toBe(false);
    expect(BrandFields.safeParse({ ...fields(), rationale: { ...rationale, nameOptions: [...rationale.nameOptions, { name: "x", why: "y" }] } }).success).toBe(false);
  });
  it("can be patched partially", () => {
    expect(BrandPatch.safeParse({ rationale: { gap: "A new gap" } }).success).toBe(true);
  });
});

describe("style guide: Why this brand", () => {
  it("shows landscape, gap, names with the chosen one marked, and references", () => {
    const html = renderStyleGuide(env, brand({ rationale }));
    const why = html.slice(html.indexOf('id="sg-why"'), html.indexOf('id="sg-story"'));
    expect(why).toContain("Why this brand");
    expect(why).toContain("Prices cluster at ₹2,500–₹4,000");
    expect(why).toContain("Hand-knitted sweaters with the knitter named");
    expect(why).toMatch(/<li class="chosen"><strong>Oonu<span class="pick">Chosen<\/span>/);
    expect(why).toContain("Kullu Knits");
    expect(why).toContain("https://www.nicobar.com");
    expect(html.indexOf('id="sg-why"')).toBeLessThan(html.indexOf('id="sg-palette"'));
  });
  it("still lists references when there is no rationale", () => {
    const html = renderStyleGuide(env, brand());
    expect(html).toContain('id="sg-why"');
    expect(html).toContain("Brands we looked at");
    expect(html).not.toContain("Names considered");
  });
  it("escapes rationale text", () => {
    const html = renderStyleGuide(env, brand({ rationale: { ...rationale, gap: "<script>alert(1)</script>" } }));
    expect(html).not.toContain("<script>alert(1)");
  });
});

describe("landing page", () => {
  const html = renderHome({
    mcpUrl: "https://storefront-agent.example/mcp",
    brands: [
      { id: "oonu", name: "Oonu", category: "wool knitwear", product: { handle: "dhauladhar-crewneck", title: "Dhauladhar Crewneck", image: "https://cdn.shopify.com/s/files/x.jpg" } },
      { id: "new-brand", name: "<b>New</b>", category: "tea" },
    ],
  });

  it("has the connector URL, brand cards with three links, 4 prompts and the built-with list", () => {
    expect(html).toContain('<code class="mono" id="connector">https://storefront-agent.example/mcp</code>');
    expect(html).toContain('href="/b/oonu/p/dhauladhar-crewneck">Product page');
    expect(html).toContain('href="/b/oonu/style">Style guide');
    expect(html).toContain('href="/b/oonu">Shop');
    expect(EXAMPLE_PROMPTS.filter((p) => p.mode === "Autopilot")).toHaveLength(2);
    expect(EXAMPLE_PROMPTS.filter((p) => p.mode === "Guided")).toHaveLength(2);
    expect(html.match(/class="copy"/g)).toHaveLength(5);
    expect(html).toContain("Shopify-hosted checkout");
    expect(html).toContain('Image generation with <a href="https://developers.cloudflare.com/workers-ai/models/flux-2-klein-9b/">FLUX.2 [klein] 9B</a> on Workers AI.');
  });
  it("escapes brand names and hides the repo link until it's set", () => {
    expect(html).toContain("&lt;b&gt;New&lt;/b&gt;");
    expect(html).not.toContain("GitHub");
    expect(renderHome({ mcpUrl: "x", brands: [], repoUrl: "https://github.com/o/r" })).toContain('href="https://github.com/o/r"');
  });
  it("has no em dashes, emoji, external scripts or AI-powered wording", () => {
    expect(html).not.toContain("—");
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).not.toMatch(/ai-powered/i);
  });
});

describe("image prompts", () => {
  const b = brand();
  it("use natural light and realism cues, never dramatic studio lighting", () => {
    for (const kind of IMAGE_KINDS) {
      const p = buildPrompt({ brand: b, subject: "a rust wool sweater", kind, hasReferences: false });
      expect(p, kind).not.toMatch(/dramatic|studio lighting/i);
    }
    expect(buildPrompt({ brand: b, subject: "a rust wool sweater", kind: "lifestyle", hasReferences: false })).toMatch(/candid.*lived-in.*imperfections/is);
    expect(buildPrompt({ brand: b, subject: "a rust wool sweater", kind: "packshot", hasReferences: false })).toMatch(/natural daylight.*not a 3D render/is);
  });
});

describe("templates", () => {
  it("contain no em dashes outside comments", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const { dirname, join } = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "render");
    const files = [
      ...readdirSync(dir).filter((f: string) => /\.(ts|js)$/.test(f)).map((f: string) => join(dir, f)),
      ...readdirSync(join(dir, "sections")).map((f: string) => join(dir, "sections", f)),
    ];
    for (const file of files) {
      const code = readFileSync(file, "utf8")
        .split("\n")
        .filter((l: string) => !/^\s*(\/\/|\*|\/\*)/.test(l))
        .join("\n");
      expect(code, file).not.toMatch(/—|&mdash;|&#8212;/);
    }
  });
});
