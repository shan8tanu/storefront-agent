import type { SectionOf } from "../../brand/schema";
import { paragraphs, sectionHeading, sectionImage } from "./shared";

export function renderStory(s: SectionOf<"story">, id: string): string {
  return `
<section class="sec-story${s.image ? " has-image" : ""}" aria-labelledby="${id}">
  ${s.image ? `<figure class="story-media">${sectionImage(s.image, s.imageAlt ?? "", "100vw")}</figure>` : ""}
  <div class="story-copy">
    ${sectionHeading(s.heading, id)}
    <div class="section-body">${paragraphs(s.body)}</div>
  </div>
</section>`;
}

export const STORY_CSS = `
.sec-story{display:grid;gap:2rem}
.story-media{margin:0;aspect-ratio:16/9;overflow:hidden;border-radius:var(--radius-img);background:var(--surface)}
.story-media img{width:100%;height:100%;object-fit:cover}
.story-copy{max-width:46rem}
.sec-story:not(.has-image) .story-copy{margin-inline:auto;text-align:center}
.sec-story:not(.has-image) .section-title{margin-inline:auto}
.story-copy .section-body{font-size:clamp(1.1rem,2.4vw,1.3rem);line-height:1.6}
.sec-story:not(.has-image) .section-body p{margin-inline:auto}
`;
