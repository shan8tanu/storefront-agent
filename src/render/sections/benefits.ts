import type { SectionOf } from "../../brand/schema";
import { esc } from "../html";
import { brandIcon } from "../icons";
import { sectionHeading } from "./shared";

export function renderBenefits(s: SectionOf<"benefits">, id: string): string {
  return `
<section class="sec-benefits" ${s.heading ? `aria-labelledby="${id}"` : `aria-label="Highlights"`}>
  ${sectionHeading(s.heading, id)}
  <ul class="benefits-list">${s.items
    .map((i) => `<li><span class="benefit-icon">${brandIcon(i.icon, 26)}</span><span class="benefit-label">${esc(i.label)}</span></li>`)
    .join("")}</ul>
</section>`;
}

export const BENEFITS_CSS = `
.benefits-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,1fr);gap:.75rem}
@media (min-width:720px){.benefits-list{grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:1rem}}
.benefits-list li{display:flex;flex-direction:column;align-items:flex-start;gap:.9rem;padding:1.35rem 1.15rem;background:var(--surface);border:var(--border-w) solid var(--border);border-radius:var(--radius-card)}
.benefit-icon{display:grid;place-items:center;width:3rem;height:3rem;border-radius:999px;background:var(--accent);color:var(--text)}
.benefit-label{font-weight:700;line-height:1.3}
`;
