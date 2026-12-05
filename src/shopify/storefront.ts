import type { Env } from "../env";
import { shopDomain } from "./admin";

interface Money {
  amount: string;
  currencyCode: string;
}

export interface StorefrontProduct {
  id: string;
  handle: string;
  title: string;
  vendor: string;
  productType: string;
  tags: string[];
  descriptionHtml: string;
  availableForSale: boolean;
  options: { name: string; optionValues: { name: string }[] }[];
  images: { nodes: { url: string; altText: string | null; width: number | null; height: number | null }[] };
  variants: {
    nodes: {
      id: string;
      title: string;
      sku: string | null;
      availableForSale: boolean;
      price: Money;
      compareAtPrice: Money | null;
      selectedOptions: { name: string; value: string }[];
      image: { url: string; altText: string | null } | null;
    }[];
  };
}

export async function storefrontGraphql<T>(env: Env, query: string, variables?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://${shopDomain(env)}/api/${env.SHOPIFY_API_VERSION}/graphql.json`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Storefront-Access-Token": env.SHOPIFY_STOREFRONT_TOKEN,
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) {
    throw new Error(`Shopify Storefront API HTTP ${res.status}: ${(await res.text()).slice(0, 500)}`);
  }
  const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (body.errors?.length) {
    throw new Error(`Shopify Storefront API error: ${body.errors.map((e) => e.message).join("; ")}`);
  }
  if (!body.data) throw new Error("Shopify Storefront API returned no data");
  return body.data;
}

const PRODUCT_BY_HANDLE = `
  query ProductByHandle($handle: String!) {
    product(handle: $handle) {
      id
      handle
      title
      vendor
      productType
      tags
      descriptionHtml
      availableForSale
      options { name optionValues { name } }
      images(first: 20) { nodes { url altText width height } }
      variants(first: 100) {
        nodes {
          id
          title
          sku
          availableForSale
          price { amount currencyCode }
          compareAtPrice { amount currencyCode }
          selectedOptions { name value }
          image { url altText }
        }
      }
    }
  }
`;

/** Returns null when the product doesn't exist or isn't published to this storefront. */
export async function getProductByHandle(env: Env, handle: string): Promise<StorefrontProduct | null> {
  const data = await storefrontGraphql<{ product: StorefrontProduct | null }>(env, PRODUCT_BY_HANDLE, { handle });
  return data.product;
}
