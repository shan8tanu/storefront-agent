import type { SectionOf } from "../../brand/schema";
import { esc } from "../html";
import { paragraphs, sectionHeading } from "./shared";

export function renderHowTo(s: SectionOf<"how_to">, id: string): string {
  return `
<section class="sec-howto" aria-labelledby="${id}">
  ${sectionHeading(s.heading, id)}
  <ol class="steps">${s.steps
    .map(
      (step, i) => `
    <li>
      <span class="step-num display" aria-hidden="true">${String(i + 1).padStart(2, "0")}</span>
      <h3>${esc(step.title)}</h3>
      <div class="section-body">${paragraphs(step.body)}</div>
    </li>`,
    )
    .join("")}</ol>
</section>`;
}

export const HOW_TO_CSS = `
.steps{list-style:none;margin:0;padding:0;display:grid;gap:1rem;counter-reset:none}
@media (min-width:720px){.steps{grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:1.25rem}}
.steps li{padding:1.5rem;background:var(--surface);border:var(--border-w) solid var(--border);border-radius:var(--radius-card)}
.step-num{display:block;font-size:2.75rem;color:var(--primary);margin-bottom:.75rem}
.steps h3{margin:0 0 .5rem;font-size:1.1rem;line-height:1.3}
.steps .section-body{color:var(--muted);font-size:.95rem}
`;
