import type { Env } from "../env";
import { adminGraphql } from "./admin";

interface ProductMedia {
  id: string;
  handle: string;
  title: string;
  tags: string[];
  media: { nodes: { id: string; image?: { url: string } | null }[] };
}

const PRODUCT_BY_HANDLE = `
  query ProductMedia($handle: String!) {
    productByIdentifier(identifier: { handle: $handle }) {
      id
      handle
      title
      tags
      media(first: 100) { nodes { id ... on MediaImage { image { url } } } }
    }
  }
`;

const REORDER_MEDIA = `
  mutation ReorderMedia($id: ID!, $moves: [MoveInput!]!) {
    productReorderMedia(id: $id, moves: $moves) {
      job { id }
      mediaUserErrors { field message }
    }
  }
`;

// productCreateMedia / productDeleteMedia are deprecated in 2026-10: productUpdate(media:) adds,
// fileUpdate(referencesToRemove) detaches the old files from the product without deleting them.
const ADD_MEDIA = `
  mutation AddMedia($product: ProductUpdateInput!, $media: [CreateMediaInput!]) {
    productUpdate(product: $product, media: $media) {
      product { id media(first: 100) { nodes { id status mediaContentType } } }
      userErrors { field message }
    }
  }
`;

const DETACH_MEDIA = `
  mutation DetachMedia($files: [FileUpdateInput!]!) {
    fileUpdate(files: $files) {
      files { id }
      userErrors { field message code }
    }
  }
`;

export async function getProductMedia(env: Env, handle: string): Promise<ProductMedia | null> {
  const data = await adminGraphql<{ productByIdentifier: ProductMedia | null }>(env, PRODUCT_BY_HANDLE, { handle });
  return data.productByIdentifier;
}

/**
 * Sets the gallery to imageUrls, in that order.
 * An image already on the product (same file name: an /img/<uuid>.jpg URL or its cdn.shopify.com copy) is kept,
 * not uploaded again. Shopify would reuse the existing media for such a URL, so re-adding it and then detaching
 * "the old media" in replace mode used to drop it from the gallery.
 * replace: media not in imageUrls are detached (after the new ones are added, so the gallery is never empty).
 * append: new images go after the current ones; images already there are skipped.
 */
export async function setProductImages(
  env: Env,
  product: ProductMedia,
  imageUrls: string[],
  mode: "replace" | "append",
) {
  const before = product.media.nodes;
  const existingFor = (url: string) => {
    const name = fileName(url);
    return name ? before.find((m) => fileName(m.image?.url ?? "") === name) : undefined;
  };
  const urls = [...new Set(imageUrls)];
  const toAdd = urls.filter((u) => !existingFor(u));
  const kept = new Set(urls.map((u) => existingFor(u)?.id).filter((id): id is string => !!id));

  let nodes: { id: string; status: string; mediaContentType: string }[] = [];
  if (toAdd.length) {
    const added = await adminGraphql<{
      productUpdate: { product: { media: { nodes: { id: string; status: string; mediaContentType: string }[] } } };
    }>(env, ADD_MEDIA, {
      product: { id: product.id },
      media: toAdd.map((url) => ({ originalSource: url, mediaContentType: "IMAGE", alt: product.title })),
    });
    const beforeIds = new Set(before.map((m) => m.id));
    // New media come back after the existing ones, in the order they were sent.
    nodes = added.productUpdate.product.media.nodes.filter((m) => !beforeIds.has(m.id));
  }
  const newIdFor = new Map(toAdd.map((u, i) => [u, nodes[i]?.id]));

  const detach = mode === "replace" ? before.filter((m) => !kept.has(m.id)).map((m) => m.id) : [];
  if (detach.length) {
    await adminGraphql(env, DETACH_MEDIA, { files: detach.map((id) => ({ id, referencesToRemove: [product.id] })) });
  }

  // Put the gallery in the requested order (append: after the media that were already there).
  const ordered = urls.map((u) => existingFor(u)?.id ?? newIdFor.get(u)).filter((id): id is string => !!id);
  const offset = mode === "append" ? before.filter((m) => !kept.has(m.id)).length : 0;
  const finalOrder = mode === "append" ? [...before.map((m) => m.id).filter((id) => !kept.has(id)), ...ordered] : ordered;
  const current = mode === "append" ? [...before.map((m) => m.id), ...nodes.map((n) => n.id)] : [...before.map((m) => m.id).filter((id) => kept.has(id)), ...nodes.map((n) => n.id)];
  if (kept.size && finalOrder.some((id, i) => current[i] !== id)) {
    const moves = ordered.map((id, i) => ({ id, newPosition: String(offset + i) }));
    const res = await adminGraphql<{ productReorderMedia: { mediaUserErrors: { message: string }[] } }>(env, REORDER_MEDIA, {
      id: product.id,
      moves,
    });
    const errs = res.productReorderMedia.mediaUserErrors;
    if (errs.length) throw new Error(`Images were set but could not be reordered: ${errs.map((e) => e.message).join("; ")}`);
  }

  return { removed: detach.length, kept: kept.size, media: nodes };
}

interface VariantMediaNode {
  id: string;
  status: string;
  image: { url: string } | null;
}

interface ProductVariantMedia {
  id: string;
  handle: string;
  title: string;
  tags: string[];
  options: { name: string; values: string[] }[];
  media: { nodes: VariantMediaNode[] };
  variants: {
    nodes: {
      id: string;
      selectedOptions: { name: string; value: string }[];
      media: { nodes: { id: string }[] };
    }[];
  };
}

const PRODUCT_VARIANTS = `
  query ProductVariants($handle: String!) {
    productByIdentifier(identifier: { handle: $handle }) {
      id
      handle
      title
      tags
      options { name values }
      media(first: 100) {
        nodes {
          id
          status
          ... on MediaImage { image { url } }
        }
      }
      variants(first: 100) {
        nodes {
          id
          selectedOptions { name value }
          media(first: 10) { nodes { id } }
        }
      }
    }
  }
`;

// 2026-10: productVariantAppendMedia(productId, variantMedia: [{ variantId, mediaIds }]).
// mediaIds accepts one id per variant (TOO_MANY_MEDIA_PER_INPUT_PAIR otherwise).
// The media must already be on the product and status READY (NON_READY_MEDIA otherwise).
// A variant that already has media returns PRODUCT_VARIANT_ALREADY_HAS_MEDIA, so detach first.
const APPEND_VARIANT_MEDIA = `
  mutation AppendVariantMedia($productId: ID!, $variantMedia: [ProductVariantAppendMediaInput!]!) {
    productVariantAppendMedia(productId: $productId, variantMedia: $variantMedia) {
      productVariants { id }
      userErrors { field message code }
    }
  }
`;

const DETACH_VARIANT_MEDIA = `
  mutation DetachVariantMedia($productId: ID!, $variantMedia: [ProductVariantDetachMediaInput!]!) {
    productVariantDetachMedia(productId: $productId, variantMedia: $variantMedia) {
      productVariants { id }
      userErrors { field message code }
    }
  }
`;

function fileName(url: string): string | null {
  try {
    const name = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "").toLowerCase();
    return name || null;
  } catch {
    return null;
  }
}

function findMedia(product: ProductVariantMedia, sourceUrl: string): VariantMediaNode | undefined {
  const name = fileName(sourceUrl);
  if (!name) return undefined;
  return product.media.nodes.find((m) => fileName(m.image?.url ?? "") === name);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function loadVariantProduct(env: Env, handle: string): Promise<ProductVariantMedia | null> {
  const data = await adminGraphql<{ productByIdentifier: ProductVariantMedia | null }>(env, PRODUCT_VARIANTS, { handle });
  return data.productByIdentifier;
}

/**
 * Makes sure each image is on the product, waits until Shopify has finished it,
 * then attaches that one image to every variant with the given option value.
 */
export async function setVariantImages(
  env: Env,
  handle: string,
  optionName: string,
  images: Record<string, string>,
): Promise<{ option: string; attached: { value: string; media_id: string; variants: number }[] }> {
  let product = await loadVariantProduct(env, handle);
  if (!product) throw new Error(`No product with handle "${handle}".`);

  const option = product.options.find((o) => o.name.toLowerCase() === optionName.trim().toLowerCase());
  if (!option) {
    const names = product.options.map((o) => o.name).join(", ") || "none";
    throw new Error(`No option "${optionName}". This product's options: ${names}.`);
  }

  const pairs = Object.entries(images);
  if (!pairs.length) throw new Error("Pass at least one option value in images.");

  const resolved = pairs.map(([rawValue, url]) => {
    const value = option.values.find((v) => v.toLowerCase() === rawValue.trim().toLowerCase());
    if (!value) {
      throw new Error(`"${rawValue}" is not a value of ${option.name}. Values: ${option.values.join(", ")}.`);
    }
    return { value, url };
  });

  const missing = [...new Set(resolved.map((p) => p.url))].filter((url) => !findMedia(product!, url));
  if (missing.length) {
    await adminGraphql(env, ADD_MEDIA, {
      product: { id: product.id },
      media: missing.map((url) => ({ originalSource: url, mediaContentType: "IMAGE", alt: product!.title })),
    });
  }

  // Shopify downloads and processes asynchronously. Variant attach rejects anything not READY.
  for (let attempt = 0; attempt < 10; attempt++) {
    product = await loadVariantProduct(env, handle);
    if (!product) throw new Error(`Product "${handle}" disappeared while images were processing.`);
    const pending = resolved.filter((p) => findMedia(product!, p.url)?.status !== "READY");
    const failed = pending.filter((p) => findMedia(product!, p.url)?.status === "FAILED");
    if (failed.length) {
      throw new Error(`Shopify failed to process the image for ${failed.map((p) => p.value).join(", ")}.`);
    }
    if (!pending.length) break;
    if (attempt === 9) {
      throw new Error(
        "Shopify is still processing the new images. Call set_variant_images again with the same input in a few seconds.",
      );
    }
    await sleep(1500);
  }

  const mediaFor = (url: string) => {
    const media = findMedia(product!, url);
    if (!media) throw new Error(`Could not find the uploaded image on the product (${fileName(url) ?? url}).`);
    return media.id;
  };

  const detach: { variantId: string; mediaIds: string[] }[] = [];
  const append: { variantId: string; mediaIds: string[] }[] = [];
  const attached: { value: string; media_id: string; variants: number }[] = [];

  for (const { value, url } of resolved) {
    const mediaId = mediaFor(url);
    const variants = product.variants.nodes.filter((v) =>
      v.selectedOptions.some((o) => o.name === option.name && o.value === value),
    );
    if (!variants.length) throw new Error(`No variants with ${option.name} "${value}".`);
    for (const variant of variants) {
      const already = variant.media.nodes.some((m) => m.id === mediaId);
      if (already) continue;
      const others = variant.media.nodes.map((m) => m.id);
      if (others.length) detach.push({ variantId: variant.id, mediaIds: others });
      append.push({ variantId: variant.id, mediaIds: [mediaId] });
    }
    attached.push({ value, media_id: mediaId, variants: variants.length });
  }

  if (detach.length) {
    await adminGraphql(env, DETACH_VARIANT_MEDIA, { productId: product.id, variantMedia: detach });
  }
  if (append.length) {
    await adminGraphql(env, APPEND_VARIANT_MEDIA, { productId: product.id, variantMedia: append });
  }

  return { option: option.name, attached };
}
