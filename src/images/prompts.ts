import type { Brand } from "../brand/schema";

export const IMAGE_KINDS = ["packshot", "lifestyle", "detail", "texture", "flatlay"] as const;
export type ImageKind = (typeof IMAGE_KINDS)[number];

/**
 * Realism cues: natural daylight, lived-in Indian settings, candid handheld framing, small imperfections and
 * believable props. Studio drama (hard spotlights, smoke, glossy reflections) only comes in if the brand's own
 * imagery style asks for it, via the Style line.
 */
const KIND_TEMPLATES: Record<ImageKind, (subject: string, brand: Brand) => string> = {
  packshot: (s) =>
    `Real product photograph of ${s} for an online shop. Plain seamless background, soft natural daylight from a large window, gentle contact shadow, product centred and fully in frame, true-to-life colours and material texture, crisp focus. It should look like a photo of a real object, not a 3D render.`,
  lifestyle: (s, b) =>
    `Candid, handheld-style photograph of ${s} being used in a lived-in everyday place in ${b.market} (a home, a street, a cafe table or a work desk, whichever fits the audience of a ${b.category} brand: "${b.tagline}"). Natural daylight, believable everyday props, slight imperfections such as a crease, uneven light or a little clutter. Looks like a real moment, not a staged ad.`,
  detail: (s) =>
    `Macro close-up photograph of ${s} in natural daylight, showing the real material and texture with its small imperfections. Shallow depth of field.`,
  texture: (s) =>
    `Abstract background texture inspired by ${s}, in the brand's colours and materials. No product visible, suitable as a website section background.`,
  flatlay: (s) =>
    `Top-down photograph of ${s} on a real surface (a wooden table, a cotton cloth or a stone counter), with a few believable everyday props, natural daylight and a slightly imperfect, lived-in arrangement.`,
};

export interface PromptInput {
  brand: Brand;
  subject: string;
  kind: ImageKind;
  labelText?: string;
  /** Product reference images were passed (reference_image_urls). */
  hasReferences: boolean;
  /** The brand's logo PNG is attached as the last reference image (generate_image use_logo_reference). */
  hasLogoReference?: boolean;
}

export function buildPrompt({ brand, subject, kind, labelText, hasReferences, hasLogoReference }: PromptInput): string {
  const { style, background, props, avoid } = brand.imagery;
  const parts = [
    hasReferences
      ? `Keep the product from the ${hasLogoReference ? "first reference image" : "reference image"}: same shape, construction and materials. Change the colour only when the subject asks for a different one.`
      : "",
    KIND_TEMPLATES[kind](subject.trim().replace(/\.$/, ""), brand),
    `Style: ${style}.`,
    kind === "texture" ? "" : `Background and setting: ${background}.`,
    props.length && kind !== "packshot" ? `Props: ${props.join(", ")}.` : "",
    hasLogoReference
      ? `The ${hasReferences ? "last reference image" : "reference image"} is the brand's logo${labelText ? ` ("${labelText}")` : ""}. Print exactly that logo, with the same letterforms, mark and colours, once and small on the main label. No other text, letters or numbers anywhere in the image.`
      : labelText
        ? `The text "${labelText}" appears exactly once, small, on the main label only. No other text, letters or numbers anywhere in the image.`
        : "No text, no logos, no watermarks anywhere in the image.",
    "No close-up faces of real people. No third-party brand logos.",
    avoid.length ? `Avoid: ${avoid.join(", ")}.` : "",
  ];
  return parts.filter(Boolean).join(" ");
}
