import type { Brand } from "../brand/schema";

export const IMAGE_KINDS = ["packshot", "lifestyle", "detail", "texture", "flatlay"] as const;
export type ImageKind = (typeof IMAGE_KINDS)[number];

const KIND_TEMPLATES: Record<ImageKind, (subject: string, brand: Brand) => string> = {
  packshot: (s) =>
    `Studio product photograph of ${s}. Seamless background, soft contact shadow, product centred and fully in frame, e-commerce catalogue lighting, crisp focus.`,
  lifestyle: (s, b) =>
    `Lifestyle photograph of ${s} in use in a realistic everyday setting in ${b.market}, matching the audience of a ${b.category} brand ("${b.tagline}"). Natural light, authentic and candid.`,
  detail: (s) => `Macro close-up photograph of ${s}, showing the material and texture in fine detail. Shallow depth of field.`,
  texture: (s) =>
    `Abstract background texture inspired by ${s}, in the brand's colours and materials. No product visible, suitable as a website section background.`,
  flatlay: (s) => `Top-down flat lay photograph of ${s}, neatly arranged with a few complementary props on a flat surface.`,
};

export interface PromptInput {
  brand: Brand;
  subject: string;
  kind: ImageKind;
  labelText?: string;
  hasReferences: boolean;
}

export function buildPrompt({ brand, subject, kind, labelText, hasReferences }: PromptInput): string {
  const { style, background, props, avoid } = brand.imagery;
  const parts = [
    hasReferences
      ? "Keep the product from the reference image: same shape, construction and materials. Change the colour only when the subject asks for a different one."
      : "",
    KIND_TEMPLATES[kind](subject.trim().replace(/\.$/, ""), brand),
    `Style: ${style}.`,
    kind === "texture" ? "" : `Background and setting: ${background}.`,
    props.length && kind !== "packshot" ? `Props: ${props.join(", ")}.` : "",
    labelText
      ? `The text "${labelText}" appears exactly once, small, on the main label only. No other text, letters or numbers anywhere in the image.`
      : "No text, no logos, no watermarks anywhere in the image.",
    "No close-up faces of real people. No third-party brand logos.",
    avoid.length ? `Avoid: ${avoid.join(", ")}.` : "",
  ];
  return parts.filter(Boolean).join(" ");
}
