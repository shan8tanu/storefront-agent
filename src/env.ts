export interface Env {
  BRANDS: KVNamespace;
  IMAGES: R2Bucket;
  AI: Ai;
  IMAGE_TRANSFORMS: ImagesBinding;
  BROWSER: BrowserRun;

  SHOPIFY_STORE_DOMAIN: string;
  SHOPIFY_CLIENT_ID: string;
  SHOPIFY_CLIENT_SECRET: string;
  SHOPIFY_STOREFRONT_TOKEN: string;
  SHOPIFY_API_VERSION: string;
  SHOPIFY_PUBLICATION_ID?: string;
  IMAGE_PROVIDER: "workers-ai" | "fal";
  PUBLIC_BASE_URL: string;
  FAL_KEY?: string;
  /** Public GitHub repo, linked from the landing page when set. */
  REPO_URL?: string;
}
