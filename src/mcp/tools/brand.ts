import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { Brand, BrandFields, BrandPatch, formatZodError, ICON_NAMES, slug } from "../../brand/schema";
import { getBrand, getEditableBrand, listBrands, saveBrand, slugify, uniqueBrandId } from "../../brand/store";
import { copyWarningsResult, lintCopy } from "../../brand/lint";
import { sanitizeSvg } from "../../brand/svg";
import type { Env } from "../../env";
import { fontWarnings } from "../../render/theme";
import { json, type Urls } from "../urls";

type Json = Record<string, unknown>;

/** Objects merge recursively; arrays and scalars replace. */
function deepMerge(base: Json, patch: Json): Json {
  const out: Json = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    const prev = out[k];
    out[k] =
      v && typeof v === "object" && !Array.isArray(v) && prev && typeof prev === "object" && !Array.isArray(prev)
        ? deepMerge(prev as Json, v as Json)
        : v;
  }
  return out;
}

function cleanLogo(brand: Brand, warnings: string[]): Brand {
  if (!brand.logo.svg) return brand;
  const { svg, changed } = sanitizeSvg(brand.logo.svg);
  if (!svg) {
    warnings.push("logo.svg was not a usable <svg> element and was removed; the wordmark is used instead.");
    return { ...brand, logo: { ...brand.logo, svg: undefined } };
  }
  if (changed) warnings.push("logo.svg was sanitised (disallowed elements or attributes were removed).");
  return { ...brand, logo: { ...brand.logo, svg } };
}

const brandLinks = (urls: Urls, id: string) => ({ style_guide_url: urls.style(id), shop_url: urls.shop(id) });

export function registerBrandTools(server: McpServer, env: Env, urls: Urls) {
  server.registerTool(
    "create_brand",
    {
      title: "Create brand",
      description: [
        "Saves a new brand: identity, story, voice, palette, typography, shape and imagery rules. Works for any category (coffee, bags, knitwear, skincare, snacks...).",
        "Call after you've researched references and settled the positioning. The brand drives every page: the product page, shop page and style guide all restyle from it.",
        "Colours must be hex. Contrast is enforced: text on bg and onPrimary on primary must be at least 4.5:1, or the call fails and names the pair to fix.",
        "Fonts are Google Fonts family names (e.g. Anton, Fraunces, Bowlby One, Young Serif for display; Inter, DM Sans, Nunito Sans for body). The body font must ship weights 400, 500 and 700.",
        "trustPoints and announcement must be true statements; don't promise shipping, returns or ratings you can't back up.",
        `trustPoints icons must be one of: ${ICON_NAMES.join(", ")}.`,
        "Optional mode (autopilot or guided) records how you're building it with the user, so a later chat on this brand keeps the same style.",
        "Returns brand_id (a slug), style_guide_url and shop_url, plus warnings (e.g. a Google Font that failed to load). Share the style guide link with the user.",
      ].join(" "),
      annotations: { idempotentHint: false, destructiveHint: false },
      inputSchema: BrandFields.extend({
        slug: slug.optional().describe("Preferred brand id, e.g. 'kaapi-club'. Defaults to the name slugified; a suffix is added if taken."),
      }),
    },
    async (input) => {
      const { slug: preferred, ...fields } = input;
      const now = new Date().toISOString();
      const id = await uniqueBrandId(env, preferred ?? slugify(fields.name));
      const warnings: string[] = [];
      const brand = cleanLogo(Brand.parse({ ...fields, id, createdAt: now, updatedAt: now }), warnings);
      warnings.push(...(await fontWarnings(brand)));
      await saveBrand(env, brand);
      return json({
        brand_id: id,
        name: brand.name,
        ...brandLinks(urls, id),
        warnings,
        ...copyWarningsResult(lintCopy(brand), "update_brand"),
        next: "create_product with this brand_id, then build_pdp.",
      });
    },
  );

  server.registerTool(
    "update_brand",
    {
      title: "Update brand",
      description: [
        "Edits an existing brand in place. Use for any brand tweak (\"make it bolder\", \"warmer palette\", \"switch to a serif\", \"rounder buttons\") instead of creating a new brand.",
        "Pass only what changes in `changes`: nested objects merge (e.g. { palette: { primary: '#C2410C' } } keeps the other colours), arrays replace whole (trustPoints, voice.do, references...).",
        "Pass { mode } when the user switches between autopilot and guided.",
        "The merged brand is re-validated, including the 4.5:1 contrast rule. Every page using the brand restyles immediately.",
        "Returns the updated brand, the changed top-level keys and style_guide_url.",
      ].join(" "),
      inputSchema: z.object({
        brand_id: slug.describe("Brand id returned by create_brand"),
        changes: BrandPatch.describe("Partial brand; objects merge, arrays replace"),
      }),
    },
    async ({ brand_id, changes }) => {
      const existing = await getEditableBrand(env, brand_id);
      const merged = deepMerge(existing as unknown as Json, changes as Json);
      if (merged.announcement === "") delete merged.announcement;
      merged.updatedAt = new Date().toISOString();
      const parsed = Brand.safeParse(merged);
      if (!parsed.success) throw new Error(`Update rejected: ${formatZodError(parsed.error)}`);
      const warnings: string[] = [];
      const brand = cleanLogo(parsed.data, warnings);
      if (changes.typography) warnings.push(...(await fontWarnings(brand)));
      await saveBrand(env, brand);
      return json({
        changed: Object.keys(changes),
        ...brandLinks(urls, brand.id),
        warnings,
        ...copyWarningsResult(lintCopy(brand), "update_brand"),
        brand,
      });
    },
  );

  server.registerTool(
    "get_brand",
    {
      title: "Get brand",
      description:
        "Returns the full saved brand (palette, typography, voice, imagery rules, trust points...) plus its style guide and shop URLs. Read it before writing copy, planning images or editing, so you stay on-brand. locked: true marks a showcase brand that no tool can change. mode (autopilot or guided), if set, is how the user chose to work on this brand: keep it unless they ask to switch.",
      annotations: { readOnlyHint: true },
      inputSchema: z.object({ brand_id: slug }),
    },
    async ({ brand_id }) => {
      const brand = await getBrand(env, brand_id);
      if (!brand) throw new Error(`No brand "${brand_id}". Call list_brands to see existing ids.`);
      return json({ ...brandLinks(urls, brand.id), brand });
    },
  );

  server.registerTool(
    "list_brands",
    {
      title: "List brands",
      description:
        "Lists every saved brand (id, name, category, created date) with style guide and shop URLs. Use it to find a brand_id when the user refers to a brand by name. Some are read-only showcase brands (get_brand shows locked: true): look at them for inspiration, but build new work with create_brand.",
      annotations: { readOnlyHint: true },
    },
    async () => {
      const brands = await listBrands(env);
      return json({ brands: brands.map((b) => ({ ...b, ...brandLinks(urls, b.id) })) });
    },
  );
}
