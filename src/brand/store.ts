import type { Env } from "../env";
import type { Brand, PdpConfig } from "./schema";

const brandKey = (id: string) => `brand:${id}`;
const pdpKey = (brandId: string, handle: string) => `pdp:${brandId}:${handle}`;
const INDEX_KEY = "brands:index";

export interface BrandIndexEntry {
  id: string;
  name: string;
  category: string;
  createdAt: string;
}

export function slugify(s: string): string {
  return (
    s
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/g, "") || "brand"
  );
}

export async function getBrand(env: Env, id: string): Promise<Brand | null> {
  return env.BRANDS.get<Brand>(brandKey(id), "json");
}

export function assertUnlocked(brand: Brand): Brand {
  if (brand.locked) {
    throw new Error(`"${brand.name}" (${brand.id}) is a showcase brand; create your own with create_brand.`);
  }
  return brand;
}

/** For every tool that changes a brand or what it sells: exists and isn't a locked showcase brand. */
export async function getEditableBrand(env: Env, id: string): Promise<Brand> {
  const brand = await getBrand(env, id);
  if (!brand) throw new Error(`No brand "${id}". Call list_brands to see existing ids.`);
  return assertUnlocked(brand);
}

/** First free id among base, base-2, base-3, ... */
export async function uniqueBrandId(env: Env, base: string): Promise<string> {
  for (let n = 1; n < 100; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    if (!(await env.BRANDS.get(brandKey(id)))) return id;
  }
  return `${base}-${crypto.randomUUID().slice(0, 8)}`;
}

export async function listBrands(env: Env): Promise<BrandIndexEntry[]> {
  return (await env.BRANDS.get<BrandIndexEntry[]>(INDEX_KEY, "json")) ?? [];
}

export async function saveBrand(env: Env, brand: Brand): Promise<void> {
  await env.BRANDS.put(brandKey(brand.id), JSON.stringify(brand));
  const entry: BrandIndexEntry = { id: brand.id, name: brand.name, category: brand.category, createdAt: brand.createdAt };
  const index = (await listBrands(env)).filter((e) => e.id !== brand.id);
  index.push(entry);
  index.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  await env.BRANDS.put(INDEX_KEY, JSON.stringify(index));
}

export async function getPdp(env: Env, brandId: string, handle: string): Promise<PdpConfig | null> {
  return env.BRANDS.get<PdpConfig>(pdpKey(brandId, handle), "json");
}

export async function savePdp(env: Env, pdp: PdpConfig): Promise<void> {
  await env.BRANDS.put(pdpKey(pdp.brandId, pdp.productHandle), JSON.stringify(pdp));
}
