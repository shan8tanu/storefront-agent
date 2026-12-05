import type { Env } from "../env";
import { adminGraphql } from "./admin";

interface ProductMedia {
  id: string;
  handle: string;
  title: string;
  tags: string[];
  media: { nodes: { id: string }[] };
}

const PRODUCT_BY_HANDLE = `
  query ProductMedia($handle: String!) {
    productByIdentifier(identifier: { handle: $handle }) {
      id
      handle
      title
      tags
      media(first: 100) { nodes { id } }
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

export async function setProductImages(
  env: Env,
  product: ProductMedia,
  imageUrls: string[],
  mode: "replace" | "append",
) {
  const before = product.media.nodes.map((m) => m.id);
  const added = await adminGraphql<{
    productUpdate: { product: { media: { nodes: { id: string; status: string; mediaContentType: string }[] } } };
  }>(env, ADD_MEDIA, {
    product: { id: product.id },
    media: imageUrls.map((url) => ({ originalSource: url, mediaContentType: "IMAGE", alt: product.title })),
  });

  // Add first, then detach, so the product never shows an empty gallery.
  if (mode === "replace" && before.length) {
    await adminGraphql(env, DETACH_MEDIA, {
      files: before.map((id) => ({ id, referencesToRemove: [product.id] })),
    });
  }

  const nodes = added.productUpdate.product.media.nodes.filter((m) => mode === "append" || !before.includes(m.id));
  return { removed: mode === "replace" ? before.length : 0, media: nodes };
}
