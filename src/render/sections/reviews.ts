import type { SectionOf } from "../../brand/schema";
import { esc } from "../html";
import { sectionHeading } from "./shared";

// Honest empty state: no stars, counts or invented quotes until a real reviews source exists.
export function renderReviews(s: SectionOf<"reviews">, id: string, productTitle: string): string {
  return `
<section class="sec-reviews" aria-labelledby="${id}">
  ${sectionHeading(s.heading ?? "Reviews", id)}
  <div class="reviews-empty">
    <p class="display reviews-lead">No reviews yet &mdash; be the first</p>
    <p>Tried ${esc(productTitle)}? Reviews are opening soon, and yours could be the first one here.</p>
  </div>
</section>`;
}

export const REVIEWS_CSS = `
.reviews-empty{padding:clamp(2rem,6vw,3.5rem);text-align:center;border:var(--border-w) dashed var(--muted);border-radius:var(--radius-card);background:var(--surface)}
.reviews-lead{font-size:calc(clamp(1.6rem,4.5vw,2.25rem) * var(--scale));margin:0 0 .75rem}
.reviews-empty p:last-child{margin:0 auto;max-width:34rem;color:var(--muted)}
`;
