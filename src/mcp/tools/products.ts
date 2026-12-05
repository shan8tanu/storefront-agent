import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { httpsUrl, slug } from "../../brand/schema";
import { copyWarningsResult, lintCopy } from "../../brand/lint";
import { getBrand, getEditableBrand, getPdp } from "../../brand/store";
import type { Env } from "../../env";
import { adminGraphql, adminProductUrl, getPublicationId } from "../../shopify/admin";
import { sanitizeHtml } from "../../render/sanitize-html";
import { getProductByHandle } from "../../shopify/storefront";
import { PRODUCT_CARD_TOOL_META, productCardData } from "../app";
import { json, type Urls } from "../urls";

const PRODUCT_SET = `
  mutation CreateProduct($input: ProductSetInput!) {
    productSet(synchronous: true, input: $input) {
      product {
        id
        legacyResourceId
        handle
        title
        status
        vendor
        tags
        media(first: 20) { nodes { id status mediaContentType } }
        variants(first: 100) {
          nodes {
            id
            title
            sku
            price
            compareAtPrice
            inventoryPolicy
            selectedOptions { name value }
          }
        }
      }
      userErrors { field message code }
    }
  }
`;

const PRODUCT_UPDATE = `
  mutation UpdateProduct($product: ProductUpdateInput!) {
    productUpdate(product: $product) {
      product { id handle title productType }
      userErrors { field message }
    }
  }
`;

const PUBLISH = `
  mutation Publish($id: ID!, $publicationId: ID!) {
    publishablePublish(id: $id, input: { publicationId: $publicationId }) {
      publishable { publishedOnPublication(publicationId: $publicationId) }
      userErrors { field message }
    }
  }
`;

interface ProductSetResult {
  productSet: {
    product: {
      id: string;
      legacyResourceId: string;
      handle: string;
      title: string;
      status: string;
      vendor: string;
      tags: string[];
      media: { nodes: { id: string; status: string; mediaContentType: string }[] };
      variants: {
        nodes: {
          id: string;
          title: string;
          sku: string | null;
          price: string;
          compareAtPrice: string | null;
          inventoryPolicy: string;
          selectedOptions: { name: string; value: string }[];
        }[];
      };
    } | null;
  };
}

const createProductInput = z.object({
  brand_id: slug.describe("Brand id from create_brand; the product is sold under that brand's name."),
  title: z
    .string()
    .min(1)
    .describe("Customer-facing product name, e.g. 'Campus Sling', 'Dhauladhar Crewneck', 'Chikmagalur Chaos Blend'."),
  description_html: z
    .string()
    .max(20000)
    .describe(
      "Product description as simple HTML. Allowed: p, br, ul, ol, li, strong, em, b, i, h3, h4, and a with an https href. Everything else (other tags, all attributes, scripts) is removed.",
    ),
  product_type: z.string().optional().describe("Merchant category, e.g. 'Sling Bag', 'Sweater', 'Coffee'."),
  tags: z.array(z.string()).default([]).describe("Searchable keywords. The brand tag is added automatically."),
  options: z
    .array(
      z.object({
        name: z.string().min(1).describe("Option name, e.g. 'Size', 'Colour', 'Material', 'Grind'."),
        values: z
          .array(z.string().min(1))
          .min(1)
          .describe("Allowed values, e.g. ['S', 'M', 'L', 'XL'], ['Olive', 'Clay'], ['250g', '500g']."),
      }),
    )
    .min(1)
    .max(3)
    .describe("Up to 3 product options. Every variant must pick exactly one value for each option."),
  variants: z
    .array(
      z.object({
        option_values: z
          .record(z.string(), z.string())
          .describe('Map of option name to value, e.g. { "Colour": "Olive", "Size": "M" } or { "Size": "250g", "Grind": "Filter" }.'),
        price: z.number().positive().describe("Price in the store currency (INR), e.g. 549, 1899, 3499."),
        compare_at_price: z
          .number()
          .positive()
          .optional()
          .describe("Original price shown struck through; must be higher than price."),
        sku: z.string().optional(),
      }),
    )
    .min(1)
    .max(100)
    .describe("One entry per purchasable option combination."),
  image_urls: z
    .array(httpsUrl)
    .max(20)
    .default([])
    .describe("Publicly reachable image URLs (Shopify downloads them). The first is the main image."),
});

type CreateProductInput = z.infer<typeof createProductInput>;

function validateVariants({ options, variants }: CreateProductInput) {
  const optionNames = options.map((o) => o.name);
  if (new Set(optionNames).size !== optionNames.length) throw new Error("Option names must be unique.");

  const combos = new Set<string>();
  variants.forEach((v, i) => {
    const label = `variants[${i}]`;
    const keys = Object.keys(v.option_values);
    const missing = optionNames.filter((n) => !(n in v.option_values));
    const extra = keys.filter((k) => !optionNames.includes(k));
    if (missing.length || extra.length) {
      throw new Error(
        `${label}.option_values must have exactly the keys ${JSON.stringify(optionNames)}` +
          (missing.length ? `; missing ${JSON.stringify(missing)}` : "") +
          (extra.length ? `; unknown ${JSON.stringify(extra)}` : ""),
      );
    }
    for (const option of options) {
      const value = v.option_values[option.name];
      if (!option.values.includes(value)) {
        throw new Error(`${label}: "${value}" is not a listed value of option "${option.name}".`);
      }
    }
    const combo = optionNames.map((n) => v.option_values[n]).join(" / ");
    if (combos.has(combo)) throw new Error(`${label}: duplicate option combination "${combo}".`);
    combos.add(combo);
    if (v.compare_at_price !== undefined && v.compare_at_price <= v.price) {
      throw new Error(`${label}: compare_at_price (${v.compare_at_price}) must be higher than price (${v.price}).`);
    }
  });
}

export function registerProductTools(server: McpServer, env: Env, urls: Urls) {
  server.registerTool(
    "create_product",
    {
      title: "Create product in Shopify",
      description: [
        "Creates a real, ACTIVE product in the Shopify store under an existing brand (vendor = brand name, tag brand:<id>) and publishes it to the Headless storefront so its product page and cart work.",
        "Call once per product, after create_brand and after images exist. Each call creates a NEW product (no dedupe), so don't retry a call that succeeded.",
        "Provide options (max 3, e.g. Colour + Size for bags and apparel, Size + Grind for coffee, Material for accessories) and one variant per option combination with an INR price and optional compare_at_price for a sale price.",
        "Variants are always purchasable (inventory policy CONTINUE). image_urls must be public https URLs; Shopify fetches them asynchronously.",
        "Returns the handle (pass it to build_pdp), product id, variant ids with option values and prices, publish status, pdp_url and the admin URL.",
      ].join(" "),
      annotations: { idempotentHint: false, destructiveHint: false },
      inputSchema: createProductInput,
    },
    async (input) => {
      const brand = await getEditableBrand(env, input.brand_id);
      validateVariants(input);

      const descriptionHtml = sanitizeHtml(input.description_html);
      const tags = [...new Set([...input.tags, `brand:${brand.id}`])];
      const files = input.image_urls.map((url) => ({ originalSource: url, alt: input.title, contentType: "IMAGE" }));

      const { productSet } = await adminGraphql<ProductSetResult>(env, PRODUCT_SET, {
        input: {
          title: input.title,
          descriptionHtml,
          productType: input.product_type,
          vendor: brand.name,
          tags,
          status: "ACTIVE",
          productOptions: input.options.map((o, i) => ({
            name: o.name,
            position: i + 1,
            values: o.values.map((name) => ({ name })),
          })),
          variants: input.variants.map((v) => ({
            optionValues: Object.entries(v.option_values).map(([optionName, name]) => ({ optionName, name })),
            price: v.price.toFixed(2),
            compareAtPrice: v.compare_at_price?.toFixed(2),
            sku: v.sku,
            inventoryPolicy: "CONTINUE",
          })),
          files: files.length ? files : undefined,
        },
      });

      const product = productSet.product;
      if (!product) throw new Error("productSet returned no product.");

      let published = false;
      let publishError: string | undefined;
      try {
        const publicationId = await getPublicationId(env);
        const res = await adminGraphql<{
          publishablePublish: { publishable: { publishedOnPublication: boolean } | null };
        }>(env, PUBLISH, { id: product.id, publicationId });
        published = res.publishablePublish.publishable?.publishedOnPublication ?? false;
      } catch (err) {
        publishError = err instanceof Error ? err.message : String(err);
      }

      return json({
        handle: product.handle,
        product_id: product.id,
        title: product.title,
        status: product.status,
        vendor: product.vendor,
        tags: product.tags,
        published_to_headless: published,
        ...(descriptionHtml !== input.description_html && {
          description_note: "Unsupported HTML was removed from description_html (only simple formatting tags are kept).",
        }),
        ...(publishError && {
          publish_error: `Product was created but not published: ${publishError}. Don't recreate it.`,
        }),
        pdp_url: urls.pdp(brand.id, product.handle),
        shop_url: urls.shop(brand.id),
        admin_url: adminProductUrl(env, product.legacyResourceId),
        ...copyWarningsResult(
          lintCopy({ title: input.title, product_type: input.product_type, description_html: descriptionHtml, options: input.options }),
          "update_product",
        ),
        next: "build_pdp with this handle to add the subtitle and content sections.",
        images: product.media.nodes.map((m) => ({ id: m.id, status: m.status })),
        variants: product.variants.nodes.map((v) => ({
          id: v.id,
          title: v.title,
          option_values: Object.fromEntries(v.selectedOptions.map((o) => [o.name, o.value])),
          price: v.price,
          compare_at_price: v.compareAtPrice,
          sku: v.sku,
        })),
      });
    },
  );

  server.registerTool(
    "get_product",
    {
      title: "Get product (storefront view)",
      description:
        "Reads a product by handle through the Storefront API, i.e. exactly what the Headless storefront and product page can see: title, description, options, variants (ids, prices, compare-at, availability), and images. Returns found: false if the product doesn't exist or isn't published to the Headless storefront. In clients that support MCP Apps the result also shows as an interactive product card in the chat.",
      annotations: { readOnlyHint: true },
      inputSchema: z.object({
        handle: z.string().min(1).describe("Product handle returned by create_product."),
      }),
      _meta: PRODUCT_CARD_TOOL_META,
    },
    async ({ handle }) => {
      const product = await getProductByHandle(env, handle);
      if (!product) return json({ found: false, handle });
      const brandTag = product.tags.find((t) => t.startsWith("brand:"));
      const brand = brandTag ? await getBrand(env, brandTag.slice("brand:".length)) : null;
      const text = json({
        found: true,
        id: product.id,
        handle: product.handle,
        title: product.title,
        vendor: product.vendor,
        product_type: product.productType,
        tags: product.tags,
        available_for_sale: product.availableForSale,
        description_html: product.descriptionHtml,
        options: product.options.map((o) => ({ name: o.name, values: o.optionValues.map((v) => v.name) })),
        images: product.images.nodes,
        variants: product.variants.nodes.map((v) => ({
          id: v.id,
          title: v.title,
          sku: v.sku,
          available_for_sale: v.availableForSale,
          option_values: Object.fromEntries(v.selectedOptions.map((o) => [o.name, o.value])),
          price: v.price,
          compare_at_price: v.compareAtPrice,
        })),
      });
      if (!brand) return text;
      const pdp = await getPdp(env, brand.id, product.handle);
      // Rendered as an interactive product card by clients that support MCP Apps; ignored by others.
      return { ...text, structuredContent: { product_card: productCardData(brand, product, urls, pdp?.subtitle) } };
    },
  );

  server.registerTool(
    "update_product",
    {
      title: "Update product copy",
      description: [
        "Edits an existing product's customer-facing copy in Shopify: title, description_html and/or product_type. Pass only what changes.",
        "Use it to fix copy_warnings from create_product, or when the user asks to reword the product. Options, variants, prices and images are not changed here (images: set_product_images).",
        "description_html follows the same rules as create_product: simple formatting tags only; anything else is removed.",
        "The handle and product page URL stay the same. Returns the updated title and pdp_url, plus copy_warnings if the new copy still has issues.",
      ].join(" "),
      annotations: { idempotentHint: true, destructiveHint: false },
      inputSchema: z.object({
        brand_id: slug.describe("Brand that sells the product"),
        handle: z.string().min(1).describe("Product handle from create_product"),
        title: z.string().trim().min(1).max(120).optional(),
        description_html: z.string().max(20000).optional(),
        product_type: z.string().trim().max(80).optional(),
      }),
    },
    async ({ brand_id, handle, title, description_html, product_type }) => {
      if (title === undefined && description_html === undefined && product_type === undefined) {
        throw new Error("Nothing to update: pass title, description_html or product_type.");
      }
      await getEditableBrand(env, brand_id);
      const existing = await getProductByHandle(env, handle);
      if (!existing) throw new Error(`No product "${handle}" is visible on the storefront.`);
      if (!existing.tags.includes(`brand:${brand_id}`)) {
        throw new Error(`Product "${handle}" belongs to a different brand (it isn't tagged brand:${brand_id}).`);
      }
      const descriptionHtml = description_html === undefined ? undefined : sanitizeHtml(description_html);
      const { productUpdate } = await adminGraphql<{
        productUpdate: {
          product: { id: string; handle: string; title: string; productType: string } | null;
          userErrors: { field: string[] | null; message: string }[];
        };
      }>(env, PRODUCT_UPDATE, {
        product: { id: existing.id, title, descriptionHtml, productType: product_type },
      });
      if (productUpdate.userErrors.length || !productUpdate.product) {
        throw new Error(`Shopify rejected the update: ${productUpdate.userErrors.map((e) => e.message).join("; ") || "no product returned"}`);
      }
      const after = {
        title: productUpdate.product.title,
        product_type: productUpdate.product.productType,
        description_html: descriptionHtml ?? existing.descriptionHtml,
      };
      return json({
        handle: productUpdate.product.handle,
        title: after.title,
        changed: [title !== undefined && "title", description_html !== undefined && "description_html", product_type !== undefined && "product_type"].filter(Boolean),
        ...(descriptionHtml !== undefined && descriptionHtml !== description_html && {
          description_note: "Unsupported HTML was removed from description_html (only simple formatting tags are kept).",
        }),
        pdp_url: urls.pdp(brand_id, handle),
        ...copyWarningsResult(lintCopy(after), "update_product"),
      });
    },
  );
}
