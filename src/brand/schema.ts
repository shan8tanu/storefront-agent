import { z } from "zod";

// ---------- primitives ----------

export const hexColor = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}){1,2}$/, "must be a hex colour like #1A2B3C")
  .describe("Hex colour, e.g. #1A2B3C");

const fontFamily = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9 ]{0,59}$/, 'must be a plain Google Fonts family name, e.g. "DM Sans" (letters, digits, spaces)');

/** https only. z.string().url() alone accepts javascript: and data: URLs, so never use it for anything rendered as a link. */
export const httpsUrl = z
  .string()
  .url()
  .refine((u) => {
    try {
      return new URL(u).protocol === "https:";
    } catch {
      return false;
    }
  }, "must be an https URL");

const line = (max: number) => z.string().trim().min(1).max(max);

/** Plain text; blank lines separate paragraphs. No HTML. */
const prose = (max: number) => z.string().trim().min(1).max(max);

export const ICON_NAMES = [
  "bag", "bean", "bolt", "box", "check", "clock", "cup", "drop", "feather", "flame", "hand", "heart", "layers",
  "leaf", "moon", "mountain", "needle", "recycle", "ruler", "shield", "shirt", "sparkle", "star", "sun", "truck",
] as const;

export type IconName = (typeof ICON_NAMES)[number];

/** How the agent works with the user: autopilot runs end to end, guided stops at checkpoints. */
export const AGENT_MODES = ["autopilot", "guided"] as const;
export type AgentMode = (typeof AGENT_MODES)[number];
export const agentMode = z
  .enum(AGENT_MODES)
  .describe("How this brand is being built: autopilot (end to end) or guided (checkpoints with the user). Saved so a later chat keeps the same style.");

export const iconName = z.enum(ICON_NAMES).describe(`Named icon, one of: ${ICON_NAMES.join(", ")}`);

export const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be lowercase letters, digits and hyphens")
  .max(48);

// ---------- contrast ----------

function luminance(hex: string): number {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const MIN_CONTRAST = 4.5;

// ---------- brand ----------

export const PaletteFields = z.object({
  bg: hexColor.describe("Page background"),
  surface: hexColor.describe("Cards, drawer footer, chips"),
  text: hexColor.describe("Main text; needs 4.5:1 contrast on bg"),
  muted: hexColor.describe("Secondary text"),
  primary: hexColor.describe("Main CTA colour (Add to cart)"),
  onPrimary: hexColor.describe("Text on primary; needs 4.5:1 contrast on primary"),
  accent: hexColor.describe("Badges, highlights, icon circles"),
  border: hexColor.describe("Hairlines and card borders"),
  sale: hexColor.describe("Sale / error text"),
});

export const Palette = PaletteFields.superRefine((p, ctx) => {
  const pairs: [keyof typeof p, keyof typeof p, string][] = [
    ["text", "bg", "darken text or lighten bg"],
    ["onPrimary", "primary", "adjust onPrimary or primary"],
  ];
  for (const [fg, bg, fix] of pairs) {
    const ratio = contrastRatio(p[fg], p[bg]);
    if (ratio < MIN_CONTRAST) {
      ctx.addIssue({
        code: "custom",
        path: [fg],
        message: `${fg} (${p[fg]}) on ${bg} (${p[bg]}) has contrast ${ratio.toFixed(2)}:1; needs at least ${MIN_CONTRAST}:1. Fix the ${fg}/${bg} pair: ${fix}.`,
      });
    }
  }
});

// Base objects carry no defaults so BrandPatch can reuse them without clobbering stored values.
const fontWeight = z.number().int().min(100).max(900).multipleOf(100);
const displayCase = z.enum(["upper", "normal"]).describe("upper = ALL-CAPS headings");
const tracking = z.number().min(-0.05).max(0.2).describe("Letter spacing in em, e.g. 0.02");
const typeScale = z.enum(["compact", "normal", "editorial"]).describe("editorial = larger headings and more air");

const DisplayFontBase = z.object({
  family: fontFamily.describe('Google Fonts family for headings, e.g. "Anton", "Fraunces", "Bowlby One"'),
  googleFont: fontFamily.optional().describe("Google Fonts name if different from family (rare)"),
  weight: fontWeight.describe("A weight the font actually ships, e.g. 400"),
  case: displayCase,
  tracking,
});

const BodyFontBase = z.object({
  family: fontFamily.describe('Google Fonts family for body text, e.g. "Inter", "DM Sans", "Nunito Sans". Must ship 400, 500 and 700.'),
  googleFont: fontFamily.optional(),
  weight: fontWeight,
});

export const Typography = z.object({
  display: DisplayFontBase.extend({
    weight: fontWeight.default(400),
    case: displayCase.default("normal"),
    tracking: tracking.default(0),
  }),
  body: BodyFontBase.extend({ weight: fontWeight.default(400) }),
  scale: typeScale.default("normal"),
});

const ShapeFields = z.object({
  radius: z.enum(["none", "sm", "md", "lg", "pill"]).describe("Corner style for buttons, chips and cards"),
  buttonStyle: z.enum(["solid", "outline"]).describe("solid = filled primary CTA; outline = bordered CTA"),
  borderWeight: z.union([z.literal(1), z.literal(2)]).describe("Border thickness in px"),
});

const LogoFields = z.object({
  wordmark: line(40).describe("Text logo, rendered in the display font"),
  svg: z
    .string()
    .max(20000)
    .optional()
    .describe("Optional simple SVG logo (svg/g/path/rect/circle/ellipse/line/polyline/polygon/text/tspan/defs/linearGradient/stop only). Sanitised on save."),
  monogram: z
    .string()
    .regex(/^[\p{L}\p{N}]{1,2}$/u, "must be 1-2 letters or digits")
    .optional()
    .describe("1-2 characters for the favicon, e.g. KC"),
});

const VoiceFields = z.object({
  adjectives: z.array(line(30)).min(2).max(6).describe("e.g. playful, warm, precise"),
  do: z.array(line(160)).min(1).max(6),
  dont: z.array(line(160)).min(1).max(6),
  sampleLines: z.array(line(200)).min(1).max(6).describe("Example headlines or microcopy in the brand voice"),
});

const ImageryBase = z.object({
  style: line(300).describe("Photo style appended to every image prompt, e.g. 'bright flash, hard shadows, saturated colour'"),
  background: line(200).describe("e.g. 'warm sand seamless backdrop'"),
  props: z.array(line(60)).max(8),
  avoid: z.array(line(60)).max(8),
});

const ImageryFields = ImageryBase.extend({
  props: ImageryBase.shape.props.default([]),
  avoid: ImageryBase.shape.avoid.default([]),
});

export const TrustPoint = z.object({
  icon: iconName.optional(),
  label: line(40).describe("Short and true, e.g. 'Free returns in 7 days', 'Handwoven in Kullu'"),
});

export const Reference = z.object({
  url: httpsUrl,
  takeaways: z.array(line(200)).max(6).default([]),
});

/** Decision trail: why this brand exists. Shown on the style guide under "Why this brand". */
const RationaleBase = z.object({
  landscape: z.array(line(200)).max(5).describe("Up to 5 short findings about the researched brands (palettes, type, price bands, tone)"),
  gap: line(400).describe("The gap those brands leave open, which this brand fills"),
  nameOptions: z
    .array(z.object({ name: line(60), why: line(200) }))
    .max(3)
    .describe("The name options you considered (up to 3), each with a one-line reason"),
  chosen: line(60).describe("The name you picked; should be one of nameOptions"),
  why: line(400).describe("Why this name and positioning won"),
});

export const Rationale = RationaleBase.extend({
  landscape: RationaleBase.shape.landscape.default([]),
  nameOptions: RationaleBase.shape.nameOptions.default([]),
});

export const BrandFields = z.object({
  name: line(60).describe("Brand name, e.g. 'Kaapi Club', 'Thaila', 'Oonu'"),
  tagline: line(140),
  category: line(60).describe("e.g. 'specialty coffee', 'handbags and slings', 'wool knitwear'"),
  market: line(60).default("India"),
  story: prose(2000).describe("2-3 short paragraphs, plain text, blank line between paragraphs"),
  voice: VoiceFields,
  palette: Palette,
  typography: Typography,
  shape: ShapeFields,
  logo: LogoFields,
  imagery: ImageryFields,
  announcement: z.string().trim().max(120).optional().describe("Top bar text; keep it true"),
  trustPoints: z.array(TrustPoint).max(4).default([]).describe("Up to 4 small promises shown under the buy buttons"),
  references: z.array(Reference).max(10).default([]),
  mode: agentMode.optional(),
  rationale: Rationale.optional().describe("Decision trail from research and positioning; fill it so the style guide can show why the brand looks this way"),
});

export const Brand = BrandFields.extend({
  id: slug,
  createdAt: z.string(),
  updatedAt: z.string(),
  /** Showcase brands are read-only over MCP. Not in BrandFields/BrandPatch, so no tool can set or clear it;
   * toggle it with scripts/lock-brands.mjs (writes KV directly). */
  locked: z.boolean().optional(),
});

/** update_brand input: nested objects merge, arrays replace. */
export const BrandPatch = z
  .object({
    name: BrandFields.shape.name,
    tagline: BrandFields.shape.tagline,
    category: BrandFields.shape.category,
    market: line(60),
    story: BrandFields.shape.story,
    voice: VoiceFields.partial(),
    palette: PaletteFields.partial(),
    typography: z
      .object({ display: DisplayFontBase.partial(), body: BodyFontBase.partial(), scale: typeScale })
      .partial(),
    shape: ShapeFields.partial(),
    logo: LogoFields.partial(),
    imagery: ImageryBase.partial(),
    announcement: z.string().trim().max(120).describe('Top bar text; "" removes it'),
    trustPoints: z.array(TrustPoint).max(4),
    references: z.array(Reference).max(10),
    mode: agentMode,
    rationale: RationaleBase.partial(),
  })
  .partial();

export type BrandInput = z.input<typeof BrandFields>;
export type Brand = z.output<typeof Brand>;
export type BrandPatch = z.output<typeof BrandPatch>;

// ---------- PDP sections ----------

const heading = line(90);
const imageAlt = z.string().trim().max(160).optional().describe("Alt text describing the image");

export const Section = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("benefits"),
    heading: heading.optional(),
    items: z.array(z.object({ icon: iconName, label: line(60) })).min(2).max(6),
  }),
  z.object({
    type: z.literal("feature_split"),
    heading,
    body: prose(900),
    image: httpsUrl,
    imageAlt,
    imageSide: z.enum(["left", "right"]).default("left"),
  }),
  z.object({
    type: z.literal("notes"),
    heading,
    items: z.array(z.object({ label: line(40), value: line(160) })).min(1).max(10),
    scale: z
      .array(z.object({ label: line(30), value: z.number().int().min(1).max(5) }))
      .max(6)
      .optional()
      .describe("1-5 meters, e.g. Roast 3, Warmth 5, Structure 2"),
  }),
  z.object({
    type: z.literal("how_to"),
    heading,
    steps: z.array(z.object({ title: line(60), body: prose(300) })).min(2).max(8),
  }),
  z
    .object({
      type: z.literal("comparison"),
      heading,
      columns: z.array(line(30)).min(2).max(4).describe("Column headers; the first column is this brand"),
      rows: z
        .array(z.object({ label: line(60), values: z.array(z.union([z.boolean(), line(40)])) }))
        .min(2)
        .max(10)
        .describe("values align with columns; true/false render as check/cross"),
    })
    .superRefine((s, ctx) => {
      s.rows.forEach((r, i) => {
        if (r.values.length !== s.columns.length) {
          ctx.addIssue({
            code: "custom",
            path: ["rows", i, "values"],
            message: `row "${r.label}" has ${r.values.length} values but there are ${s.columns.length} columns`,
          });
        }
      });
    }),
  z.object({
    type: z.literal("story"),
    heading,
    body: prose(1500),
    image: httpsUrl.optional(),
    imageAlt,
  }),
  z.object({
    type: z.literal("gallery_strip"),
    heading: heading.optional(),
    images: z.array(httpsUrl).min(3).max(8),
  }),
  z.object({
    type: z.literal("faq"),
    heading: heading.optional(),
    items: z.array(z.object({ q: line(160), a: prose(600) })).min(2).max(10),
  }),
  z.object({ type: z.literal("reviews"), heading: heading.optional() }),
  z.object({ type: z.literal("related"), heading: heading.optional() }),
]);

export type Section = z.output<typeof Section>;
export type SectionOf<T extends Section["type"]> = Extract<Section, { type: T }>;

export const Sections = z.array(Section).max(12);

export const PdpConfig = z.object({
  brandId: slug,
  productHandle: z.string().min(1),
  subtitle: z.string().trim().max(120).optional(),
  sections: Sections,
  updatedAt: z.string(),
});

export type PdpConfig = z.output<typeof PdpConfig>;

export const PdpOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("insert"), at: z.number().int().min(0), section: Section }),
  z.object({ op: z.literal("remove"), at: z.number().int().min(0) }),
  z.object({ op: z.literal("move"), from: z.number().int().min(0), to: z.number().int().min(0) }),
  z.object({ op: z.literal("edit"), at: z.number().int().min(0), section: Section }),
]);

export type PdpOp = z.output<typeof PdpOp>;

export function formatZodError(error: z.ZodError): string {
  return error.issues.map((i) => `${i.path.length ? i.path.join(".") : "(root)"}: ${i.message}`).join("; ");
}
