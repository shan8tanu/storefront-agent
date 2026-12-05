import type { SectionOf } from "../../brand/schema";
import { paragraphs, sectionHeading, sectionImage } from "./shared";

export function renderFeatureSplit(s: SectionOf<"feature_split">, id: string): string {
  return `
<section class="sec-split${s.imageSide === "right" ? " is-right" : ""}" aria-labelledby="${id}">
  <figure class="split-media">${sectionImage(s.image, s.imageAlt ?? "", "(min-width: 900px) 50vw, 100vw")}</figure>
  <div class="split-copy">
    ${sectionHeading(s.heading, id)}
    <div class="section-body">${paragraphs(s.body)}</div>
  </div>
</section>`;
}

export const FEATURE_SPLIT_CSS = `
.sec-split{display:grid;gap:1.75rem;align-items:center}
.split-media{margin:0;aspect-ratio:4/5;overflow:hidden;border-radius:var(--radius-img);background:var(--surface);border:var(--border-w) solid var(--border)}
.split-media img{width:100%;height:100%;object-fit:cover}
.split-copy .section-body{font-size:1.075rem;color:color-mix(in srgb,var(--text) 85%,var(--bg))}
@media (min-width:900px){.sec-split{grid-template-columns:1fr 1fr;gap:4rem}.sec-split.is-right .split-media{order:2}}
`;
