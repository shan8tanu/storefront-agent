import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { formatZodError, ICON_NAMES, PdpConfig, PdpOp, Sections, slug, type Section } from "../../brand/schema";
import { getEditableBrand, getPdp, savePdp } from "../../brand/store";
import type { Env } from "../../env";
import { copyWarningsResult, lintCopy } from "../../brand/lint";
import { getProductByHandle } from "../../shopify/storefront";
import { PRODUCT_CARD_TOOL_META, productCardData } from "../app";
import { json, type Urls } from "../urls";

const SECTION_GUIDE = [
  `Section types (any category): benefits (icon + label tiles; icon must be one of: ${ICON_NAMES.join(", ")}), feature_split (image + copy side by side),`,
  "notes (label/value specs plus optional 1-5 meters: tasting notes for coffee, fabric and fit for knitwear, materials and dimensions for bags),",
  "how_to (numbered steps: brew guide, care instructions, styling tips), comparison (this brand vs alternatives; first column is the brand; true/false render as check/cross),",
  "story (origin or maker story, optional image), gallery_strip (3-8 images), faq, reviews (honest empty state, no stars or invented reviews), related (other products from the same brand; hidden if none).",
  "Text is plain; blank lines separate paragraphs. Images are any https URL; prefer image_url values from generate_image (portrait for feature_split and gallery_strip, landscape for story).",
].join(" ");

async function assertBrandProduct(env: Env, brandId: string, handle: string) {
  const brand = await getEditableBrand(env, brandId);
  const product = await getProductByHandle(env, handle);
  if (!product) {
    throw new Error(`No product "${handle}" is visible on the storefront. Check the handle returned by create_product.`);
  }
  if (!product.tags.includes(`brand:${brandId}`)) {
    throw new Error(`Product "${handle}" belongs to a different brand (it isn't tagged brand:${brandId}).`);
  }
  return { brand, product };
}

function summary(sections: Section[]) {
  return sections.map((s, i) => `${i}: ${s.type}${"heading" in s && s.heading ? ` (${s.heading})` : ""}`);
}

function applyOps(sections: Section[], ops: PdpOp[]): Section[] {
  const out = [...sections];
  ops.forEach((op, n) => {
    const where = `ops[${n}] (${op.op})`;
    const check = (i: number, max: number) => {
      if (i > max) throw new Error(`${where}: index ${i} is out of range (0-${max}).`);
    };
    switch (op.op) {
      case "insert":
        check(op.at, out.length);
        out.splice(op.at, 0, op.section);
        break;
      case "remove":
        check(op.at, out.length - 1);
        out.splice(op.at, 1);
        break;
      case "move": {
        check(op.from, out.length - 1);
        check(op.to, out.length - 1);
        const [moved] = out.splice(op.from, 1);
        out.splice(op.to, 0, moved);
        break;
      }
      case "edit":
        check(op.at, out.length - 1);
        out[op.at] = op.section;
        break;
    }
  });
  return out;
}

export function registerPageTools(server: McpServer, env: Env, urls: Urls) {
  server.registerTool(
    "build_pdp",
    {
      title: "Build product page",
      description: [
        "Creates (or fully replaces) the product page layout for one product: the subtitle under the title and the content sections shown below the buy box, in order.",
        "Call after create_product. Pick 5 to 7 sections that suit the category, and skip any that would not say something specific: e.g. coffee = notes (tasting) + how_to (brew guide) + comparison; bags = notes (materials, dimensions) + how_to (care) + gallery_strip; sweaters = story (makers) + notes (fabric, fit) + how_to (care).",
        SECTION_GUIDE,
        "The product must exist and be tagged with this brand. Returns pdp_url (share it), plus shop and style guide URLs. In clients that support MCP Apps the result also shows as an interactive product card in the chat.",
      ].join(" "),
      _meta: PRODUCT_CARD_TOOL_META,
      inputSchema: z.object({
        brand_id: slug,
        product_handle: z.string().min(1).describe("Handle returned by create_product"),
        subtitle: z
          .string()
          .trim()
          .max(120)
          .optional()
          .describe("Short line under the title, e.g. 'Medium roast · Single estate', 'Vegan leather · Fits a 14\" laptop', 'Merino blend · Relaxed fit'"),
        sections: Sections.describe("Ordered sections below the buy box (max 12)"),
      }),
    },
    async ({ brand_id, product_handle, subtitle, sections }) => {
      const { brand, product } = await assertBrandProduct(env, brand_id, product_handle);
      const pdp = PdpConfig.parse({
        brandId: brand_id,
        productHandle: product_handle,
        subtitle,
        sections,
        updatedAt: new Date().toISOString(),
      });
      await savePdp(env, pdp);
      return {
        ...json({
          pdp_url: urls.pdp(brand_id, product_handle),
          shop_url: urls.shop(brand_id),
          style_guide_url: urls.style(brand_id),
          sections: summary(pdp.sections),
          ...copyWarningsResult(lintCopy({ subtitle: pdp.subtitle, sections: pdp.sections }), "update_pdp"),
        }),
        // Rendered as an interactive product card by clients that support MCP Apps; ignored by others.
        structuredContent: { product_card: productCardData(brand, product, urls, pdp.subtitle) },
      };
    },
  );

  server.registerTool(
    "get_pdp",
    {
      title: "Get product page layout",
      description:
        "Returns the saved product page layout for one product: the subtitle and the full list of sections in order, with their 0-based index. Read it before update_pdp, so ops use the right indices, and to check what a page already says. Read-only; works on any brand.",
      annotations: { readOnlyHint: true },
      inputSchema: z.object({
        brand_id: slug,
        product_handle: z.string().min(1),
      }),
    },
    async ({ brand_id, product_handle }) => {
      const pdp = await getPdp(env, brand_id, product_handle);
      if (!pdp) return json({ found: false, brand_id, product_handle, next: "build_pdp creates the page layout." });
      return json({
        found: true,
        pdp_url: urls.pdp(brand_id, product_handle),
        subtitle: pdp.subtitle ?? null,
        section_order: summary(pdp.sections),
        sections: pdp.sections,
        updated_at: pdp.updatedAt,
      });
    },
  );

  server.registerTool(
    "update_pdp",
    {
      title: "Update product page",
      description: [
        "Edits an existing product page without rebuilding it. Use for requests like \"add an FAQ\", \"move the comparison up\", \"remove the gallery\", \"rewrite the care steps\".",
        "Either pass `sections` to replace the whole list, or `ops` applied in order: insert {at, section}, remove {at}, move {from, to}, edit {at, section} (edit replaces the section at that index).",
        "Indices are 0-based and refer to the list as it stands after earlier ops. `subtitle` updates the line under the title (\"\" removes it).",
        SECTION_GUIDE,
        "Returns pdp_url and the resulting section order.",
      ].join(" "),
      inputSchema: z.object({
        brand_id: slug,
        product_handle: z.string().min(1),
        subtitle: z.string().trim().max(120).optional(),
        sections: Sections.optional().describe("Replace all sections"),
        ops: z.array(PdpOp).max(20).optional().describe("Patch operations, applied in order"),
      }),
    },
    async ({ brand_id, product_handle, subtitle, sections, ops }) => {
      if (subtitle === undefined && !sections && !ops?.length) {
        throw new Error("Nothing to update: pass subtitle, sections, or ops.");
      }
      if (sections && ops?.length) throw new Error("Pass either sections (replace) or ops (patch), not both.");
      await getEditableBrand(env, brand_id);
      const existing = await getPdp(env, brand_id, product_handle);
      if (!existing) throw new Error(`No product page for ${brand_id}/${product_handle} yet. Call build_pdp first.`);

      const next = {
        ...existing,
        subtitle: subtitle === undefined ? existing.subtitle : subtitle || undefined,
        sections: sections ?? (ops?.length ? applyOps(existing.sections, ops) : existing.sections),
        updatedAt: new Date().toISOString(),
      };
      const parsed = PdpConfig.safeParse(next);
      if (!parsed.success) throw new Error(`Update rejected: ${formatZodError(parsed.error)}`);
      await savePdp(env, parsed.data);
      return json({
        pdp_url: urls.pdp(brand_id, product_handle),
        sections: summary(parsed.data.sections),
        ...copyWarningsResult(lintCopy({ subtitle: parsed.data.subtitle, sections: parsed.data.sections }), "update_pdp"),
      });
    },
  );
}
