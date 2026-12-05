import type { Env } from "../env";

const TOKEN_KEY = "shopify:admin_token";
const PUBLICATION_KEY = "shopify:publication_id";
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

interface GraphqlResponse<T> {
  data?: T;
  errors?: { message: string; path?: (string | number)[]; extensions?: { code?: string } }[];
}

interface UserError {
  field?: string[] | null;
  message: string;
  code?: string | null;
}

export function shopDomain(env: Env): string {
  return env.SHOPIFY_STORE_DOMAIN.replace(/^https?:\/\//, "").replace(/\/+$/, "");
}

export function adminProductUrl(env: Env, legacyResourceId: string): string {
  return `https://${shopDomain(env)}/admin/products/${legacyResourceId}`;
}

export async function getAdminToken(env: Env, { forceRefresh = false } = {}): Promise<string> {
  if (!forceRefresh) {
    const cached = await env.BRANDS.get<CachedToken>(TOKEN_KEY, "json");
    if (cached && cached.expiresAt - REFRESH_MARGIN_MS > Date.now()) return cached.accessToken;
  }

  const res = await fetch(`https://${shopDomain(env)}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: env.SHOPIFY_CLIENT_ID,
      client_secret: env.SHOPIFY_CLIENT_SECRET,
    }),
  });
  if (!res.ok) {
    throw new Error(`Shopify token exchange failed (HTTP ${res.status}): ${(await res.text()).slice(0, 300)}`);
  }

  const body = (await res.json()) as { access_token: string; expires_in: number };
  const expiresAt = Date.now() + body.expires_in * 1000;
  // KV's minimum TTL is 60s; the entry expires at the point we'd refresh anyway.
  const ttl = Math.max(60, Math.floor((expiresAt - REFRESH_MARGIN_MS - Date.now()) / 1000));
  await env.BRANDS.put(TOKEN_KEY, JSON.stringify({ accessToken: body.access_token, expiresAt } satisfies CachedToken), {
    expirationTtl: ttl,
  });
  return body.access_token;
}

/**
 * Runs an Admin GraphQL request. Throws on HTTP errors, top-level `errors`, and any
 * non-empty `userErrors` on a top-level mutation payload.
 */
export async function adminGraphql<T>(env: Env, query: string, variables?: Record<string, unknown>): Promise<T> {
  const endpoint = `https://${shopDomain(env)}/admin/api/${env.SHOPIFY_API_VERSION}/graphql.json`;
  const send = async (token: string) =>
    fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
      body: JSON.stringify({ query, variables }),
    });

  let res = await send(await getAdminToken(env));
  if (res.status === 401) {
    res = await send(await getAdminToken(env, { forceRefresh: true }));
  }
  if (!res.ok) {
    throw new Error(`Shopify Admin API HTTP ${res.status}: ${(await res.text()).slice(0, 500)}`);
  }

  const body = (await res.json()) as GraphqlResponse<T>;
  if (body.errors?.length) {
    const details = body.errors
      .map((e) => `${e.message}${e.path ? ` (at ${e.path.join(".")})` : ""}${e.extensions?.code ? ` [${e.extensions.code}]` : ""}`)
      .join("; ");
    throw new Error(`Shopify Admin API error: ${details}`);
  }
  if (!body.data) throw new Error("Shopify Admin API returned no data");

  for (const [operation, payload] of Object.entries(body.data as Record<string, unknown>)) {
    const userErrors = (payload as { userErrors?: UserError[] } | null)?.userErrors;
    if (userErrors?.length) {
      const details = userErrors
        .map((e) => `${e.field?.length ? `${e.field.join(".")}: ` : ""}${e.message}${e.code ? ` [${e.code}]` : ""}`)
        .join("; ");
      throw new Error(`Shopify ${operation} failed: ${details}`);
    }
  }
  return body.data;
}

/** The Headless storefront publication: SHOPIFY_PUBLICATION_ID, else looked up once and cached in KV. */
export async function getPublicationId(env: Env): Promise<string> {
  if (env.SHOPIFY_PUBLICATION_ID) return env.SHOPIFY_PUBLICATION_ID;

  const cached = await env.BRANDS.get(PUBLICATION_KEY);
  if (cached) return cached;

  const data = await adminGraphql<{
    publications: { nodes: { id: string; catalog: { title: string } | null }[] };
  }>(env, `query { publications(first: 50) { nodes { id catalog { title } } } }`);

  const match = data.publications.nodes.find((p) => /headless/i.test(p.catalog?.title ?? ""));
  if (!match) {
    const titles = data.publications.nodes.map((p) => p.catalog?.title ?? p.id).join(", ");
    throw new Error(`No Headless publication found (have: ${titles}). Set SHOPIFY_PUBLICATION_ID.`);
  }
  await env.BRANDS.put(PUBLICATION_KEY, match.id);
  return match.id;
}
