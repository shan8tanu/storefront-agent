import type { SectionOf } from "../../brand/schema";
import { sectionHeading, sectionImage } from "./shared";

export function renderGalleryStrip(s: SectionOf<"gallery_strip">, id: string): string {
  return `
<section class="sec-gallery" ${s.heading ? `aria-labelledby="${id}"` : `aria-label="Gallery"`}>
  ${sectionHeading(s.heading, id)}
  <div class="gallery-strip" tabindex="0" role="region" aria-label="Image gallery, scroll sideways">${s.images
    .map((url) => `<figure>${sectionImage(url, "", "(min-width: 900px) 25vw, 70vw")}</figure>`)
    .join("")}</div>
</section>`;
}

export const GALLERY_STRIP_CSS = `
.gallery-strip{display:grid;grid-auto-flow:column;grid-auto-columns:72%;gap:.85rem;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding-bottom:.25rem}
.gallery-strip::-webkit-scrollbar{display:none}
@media (min-width:720px){.gallery-strip{grid-auto-columns:calc((100% - 2.55rem) / 4)}}
.gallery-strip figure{margin:0;aspect-ratio:3/4;overflow:hidden;scroll-snap-align:start;border-radius:var(--radius-img);background:var(--surface)}
.gallery-strip img{width:100%;height:100%;object-fit:cover;transition:transform .4s ease}
.gallery-strip figure:hover img{transform:scale(1.04)}
`;
