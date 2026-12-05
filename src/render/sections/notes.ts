import type { SectionOf } from "../../brand/schema";
import { esc } from "../html";
import { sectionHeading } from "./shared";

export function renderNotes(s: SectionOf<"notes">, id: string): string {
  const scale = s.scale?.length
    ? `<div class="notes-scale">${s.scale
        .map(
          (m) => `
      <div class="meter">
        <div class="meter-head"><span>${esc(m.label)}</span><span class="meter-value">${m.value}/5</span></div>
        <div class="meter-track" role="meter" aria-label="${esc(m.label)}" aria-valuemin="1" aria-valuemax="5" aria-valuenow="${m.value}">${[1, 2, 3, 4, 5]
          .map((n) => `<span${n <= m.value ? ` class="on"` : ""}></span>`)
          .join("")}</div>
      </div>`,
        )
        .join("")}</div>`
    : "";
  return `
<section class="sec-notes" aria-labelledby="${id}">
  ${sectionHeading(s.heading, id)}
  <div class="notes-grid${scale ? " has-scale" : ""}">
    <dl class="notes-list">${s.items.map((i) => `<div><dt>${esc(i.label)}</dt><dd>${esc(i.value)}</dd></div>`).join("")}</dl>
    ${scale}
  </div>
</section>`;
}

export const NOTES_CSS = `
.notes-grid{display:grid;gap:2rem}
@media (min-width:900px){.notes-grid.has-scale{grid-template-columns:1.3fr 1fr;gap:4rem}}
.notes-list{margin:0;border-top:var(--border-w) solid var(--text)}
.notes-list div{display:grid;grid-template-columns:minmax(7rem,38%) 1fr;gap:1rem;padding:1rem 0;border-bottom:var(--border-w) solid var(--border)}
.notes-list dt{font-weight:700}
.notes-list dd{margin:0;color:color-mix(in srgb,var(--text) 85%,var(--bg))}
.notes-scale{display:grid;gap:1.35rem;align-content:start;padding:1.5rem;background:var(--surface);border:var(--border-w) solid var(--border);border-radius:var(--radius-card)}
.meter-head{display:flex;justify-content:space-between;font-weight:700;margin-bottom:.5rem}
.meter-value{color:var(--muted);font-weight:500;font-variant-numeric:tabular-nums}
.meter-track{display:grid;grid-template-columns:repeat(5,1fr);gap:.35rem}
.meter-track span{height:.6rem;border-radius:var(--radius-btn);background:var(--border)}
.meter-track span.on{background:var(--primary)}
`;
