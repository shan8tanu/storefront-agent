import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Env } from "../../env";
import { adminGraphql, adminProductUrl, getPublicationId } from "../../shopify/admin";
import { getProductByHandle } from "../../shopify/storefront";

// Phase 4 replaces this with a KV brand lookup and makes brand_id required.
const TEST_BRAND = { id: "test", name: "Brand Forge Test" };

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
  brand_id: z
    .string()
    .optional()
    .describe("Brand the product belongs to. Optional for now; omit it to use the test brand."),
  title: z.string().min(1).describe("Customer-facing product name, e.g. 'Monsoon Malabar Medium Roast'."),
  description_html: z.string().describe("Product description as simple HTML (<p>, <ul>, <strong>)."),
  product_type: z.string().optional().describe("Merchant category, e.g. 'Coffee'."),
  tags: z.array(z.string()).default([]).describe("Searchable keywords. The brand tag is added automatically."),
  options: z
    .array(
      z.object({
        name: z.string().min(1).describe("Option name, e.g. 'Size'."),
        values: z.array(z.string().min(1)).min(1).describe("Allowed values, e.g. ['250g', '500g']."),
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
          .describe("Map of option name to value, e.g. { \"Size\": \"250g\", \"Grind\": \"Filter\" }."),
        price: z.number().positive().describe("Price in the store currency (INR), e.g. 549."),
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
    .array(z.string().url())
    .max(20)
    .default([])
    .describe("Publicly reachable image URLs (Shopify downloads them). The first is the main image."),
});

type CreateProductInput = z.infer<typeof createProductInput>;

function resolveBrand(brandId: string | undefined) {
  if (brandId === undefined || brandId === TEST_BRAND.id) return TEST_BRAND;
  throw new Error(`Unknown brand_id "${brandId}". Brands aren't stored yet; omit brand_id to use the test brand.`);
}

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

const json = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });

export function registerProductTools(server: McpServer, env: Env) {
  server.registerTool(
    "create_product",
    {
      title: "Create product in Shopify",
      description: [
        "Creates a real, ACTIVE product in the Shopify store and publishes it to the Headless storefront so its product page and cart can use it.",
        "Call once per product, after the brand exists and images are generated. Each call creates a NEW product (no dedupe), so don't retry a call that succeeded.",
        "Provide options (max 3, e.g. Size, Grind) and one variant per option combination with an INR price and optional compare_at_price for a sale price.",
        "Variants are always purchasable (inventory policy CONTINUE). image_urls must be public URLs; Shopify fetches them asynchronously.",
        "Returns the handle (use it for the product page), product id, variant ids with option values and prices, publish status, and the admin URL.",
      ].join(" "),
      inputSchema: createProductInput,
    },
    async (input) => {
      const brand = resolveBrand(input.brand_id);
      validateVariants(input);

      const tags = [...new Set([...input.tags, `brand:${brand.id}`])];
      const files = input.image_urls.map((url) => ({ originalSource: url, alt: input.title, contentType: "IMAGE" }));

      const { productSet } = await adminGraphql<ProductSetResult>(env, PRODUCT_SET, {
        input: {
          title: input.title,
          descriptionHtml: input.description_html,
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
        ...(publishError && {
          publish_error: `Product was created but not published: ${publishError}. Don't recreate it.`,
        }),
        admin_url: adminProductUrl(env, product.legacyResourceId),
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
        "Reads a product by handle through the Storefront API, i.e. exactly what the Headless storefront and product page can see: title, description, options, variants (ids, prices, compare-at, availability), and images. Returns found: false if the product doesn't exist or isn't published to the Headless storefront.",
      inputSchema: z.object({
        handle: z.string().min(1).describe("Product handle returned by create_product."),
      }),
    },
    async ({ handle }) => {
      const product = await getProductByHandle(env, handle);
      if (!product) return json({ found: false, handle });
      return json({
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
    },
  );
}
