import type { SectionOf } from "../../brand/schema";
import { esc } from "../html";
import { icons } from "../icons";
import { paragraphs, sectionHeading } from "./shared";

export function renderFaq(s: SectionOf<"faq">, id: string): string {
  return `
<section class="sec-faq" aria-labelledby="${id}">
  ${sectionHeading(s.heading ?? "Questions, answered", id)}
  <div class="faq-list">${s.items
    .map(
      (i) => `
    <details>
      <summary><span>${esc(i.q)}</span><span class="faq-icon">${icons.plus}</span></summary>
      <div class="section-body">${paragraphs(i.a)}</div>
    </details>`,
    )
    .join("")}</div>
</section>`;
}

export const FAQ_CSS = `
.faq-list{border-top:var(--border-w) solid var(--text);max-width:52rem}
.faq-list details{border-bottom:var(--border-w) solid var(--border)}
.faq-list summary{display:flex;justify-content:space-between;align-items:center;gap:1rem;padding:1.15rem 0;font-weight:700;font-size:1.05rem;cursor:pointer;list-style:none}
.faq-list summary::-webkit-details-marker{display:none}
.faq-icon{flex:none;display:grid;place-items:center;width:2rem;height:2rem;border-radius:999px;border:var(--border-w) solid var(--border);transition:transform .2s ease}
.faq-list details[open] .faq-icon{transform:rotate(45deg)}
.faq-list .section-body{padding:0 0 1.25rem;color:color-mix(in srgb,var(--text) 82%,var(--bg))}
`;
