import type { Section } from "../../brand/schema";
import { BENEFITS_CSS, renderBenefits } from "./benefits";
import { COMPARISON_CSS, renderComparison } from "./comparison";
import { FAQ_CSS, renderFaq } from "./faq";
import { FEATURE_SPLIT_CSS, renderFeatureSplit } from "./feature-split";
import { GALLERY_STRIP_CSS, renderGalleryStrip } from "./gallery-strip";
import { HOW_TO_CSS, renderHowTo } from "./how-to";
import { NOTES_CSS, renderNotes } from "./notes";
import { RELATED_CSS, renderRelated } from "./related";
import { REVIEWS_CSS, renderReviews } from "./reviews";
import { SHARED_CSS, type SectionContext } from "./shared";
import { renderStory, STORY_CSS } from "./story";

export type { SectionContext } from "./shared";

const CSS: Record<Section["type"], string> = {
  benefits: BENEFITS_CSS,
  feature_split: FEATURE_SPLIT_CSS,
  notes: NOTES_CSS,
  how_to: HOW_TO_CSS,
  comparison: COMPARISON_CSS,
  story: STORY_CSS,
  gallery_strip: GALLERY_STRIP_CSS,
  faq: FAQ_CSS,
  reviews: REVIEWS_CSS,
  related: RELATED_CSS,
};

function renderSection(s: Section, i: number, ctx: SectionContext): string {
  const id = `sec-${i}-${s.type.replace(/_/g, "-")}`;
  switch (s.type) {
    case "benefits":
      return renderBenefits(s, id);
    case "feature_split":
      return renderFeatureSplit(s, id);
    case "notes":
      return renderNotes(s, id);
    case "how_to":
      return renderHowTo(s, id);
    case "comparison":
      return renderComparison(s, id);
    case "story":
      return renderStory(s, id);
    case "gallery_strip":
      return renderGalleryStrip(s, id);
    case "faq":
      return renderFaq(s, id);
    case "reviews":
      return renderReviews(s, id, ctx.product.title);
    case "related":
      return renderRelated(s, id, ctx.brand.id, ctx.related);
  }
}

/** HTML for the sections in order, plus only the CSS for the section types used. */
export function renderSections(sections: Section[], ctx: SectionContext): { html: string; css: string } {
  const html = sections.map((s, i) => renderSection(s, i, ctx)).join("");
  const css = SHARED_CSS + [...new Set(sections.map((s) => s.type))].map((t) => CSS[t]).join("");
  return { html, css };
}
