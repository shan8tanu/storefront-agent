import type { SectionOf } from "../../brand/schema";
import { esc } from "../html";
import { icons } from "../icons";
import { sectionHeading } from "./shared";

function cell(value: string | boolean): string {
  if (value === true) return `<span class="cmp-yes">${icons.check}<span class="visually-hidden">Yes</span></span>`;
  if (value === false) return `<span class="cmp-no">${icons.cross}<span class="visually-hidden">No</span></span>`;
  return esc(value);
}

export function renderComparison(s: SectionOf<"comparison">, id: string): string {
  return `
<section class="sec-compare" aria-labelledby="${id}">
  ${sectionHeading(s.heading, id)}
  <div class="cmp-scroll" role="region" aria-labelledby="${id}" tabindex="0">
    <table class="cmp">
      <thead><tr><td></td>${s.columns.map((c, i) => `<th scope="col"${i === 0 ? ` class="us"` : ""}>${esc(c)}</th>`).join("")}</tr></thead>
      <tbody>${s.rows
        .map(
          (r) =>
            `<tr><th scope="row">${esc(r.label)}</th>${r.values.map((v, i) => `<td${i === 0 ? ` class="us"` : ""}>${cell(v)}</td>`).join("")}</tr>`,
        )
        .join("")}</tbody>
    </table>
  </div>
</section>`;
}

export const COMPARISON_CSS = `
.cmp-scroll{position:relative;overflow-x:auto;border:var(--border-w) solid var(--border);border-radius:var(--radius-card);background:var(--surface)}
.cmp{width:100%;min-width:520px;border-collapse:collapse;font-variant-numeric:tabular-nums}
.cmp th,.cmp td{padding:1rem 1.1rem;text-align:center;border-bottom:var(--border-w) solid var(--border)}
.cmp tbody tr:last-child th,.cmp tbody tr:last-child td{border-bottom:0}
.cmp tbody th{text-align:left;font-weight:500}
.cmp thead th{font-weight:700;font-size:.95rem}
.cmp .us{background:color-mix(in srgb,var(--primary) 10%,var(--surface));font-weight:700}
.cmp thead .us{background:var(--primary);color:var(--on-primary)}
.cmp-yes,.cmp-no{display:inline-grid;place-items:center;width:1.75rem;height:1.75rem;border-radius:999px}
.cmp-yes{background:var(--text);color:var(--bg)}
.cmp-no{color:var(--muted);border:var(--border-w) solid var(--border)}
`;
