import { contrastRatio, type Brand } from "../brand/schema";
import type { Env } from "../env";
import { esc } from "./html";
import { brandIcon } from "./icons";
import { brandPath, logoHtml, renderLayout, spinner } from "./layout";
import { paragraphs } from "./sections/shared";
import { monogramFor } from "./theme";

const CSS = `
.sg{padding:clamp(2.5rem,7vw,5rem) 0 1rem}
.sg-hero{display:grid;gap:1.5rem;padding-bottom:clamp(2.5rem,6vw,4rem);border-bottom:var(--border-w) solid var(--border)}
.sg-kicker{margin:0;font-size:.8rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--primary)}
.sg-logo{font-family:var(--font-display);font-weight:var(--display-weight);text-transform:var(--display-case);letter-spacing:var(--display-tracking);line-height:var(--display-leading);font-size:calc(clamp(3rem,13vw,8rem) * var(--scale));margin:0}
.sg-logo .logo-svg{height:clamp(4rem,12vw,7rem)}
.sg-logo .logo-svg svg{max-width:100%}
.sg-tagline{font-size:clamp(1.15rem,2.6vw,1.45rem);max-width:40rem;margin:0}
.sg-meta{display:flex;flex-wrap:wrap;gap:.5rem}
.sg-pill{padding:.35rem .8rem;border:var(--border-w) solid var(--border);border-radius:999px;font-size:.85rem;background:var(--surface)}
.sg-section{padding:clamp(2.5rem,6vw,4rem) 0;border-bottom:var(--border-w) solid var(--border)}
.sg-section>h2{font-size:calc(clamp(1.8rem,5vw,2.6rem) * var(--scale));margin:0 0 1.75rem}
.sg-section h3{font-size:.8rem;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin:0 0 .85rem}
.sg-story{max-width:46rem;font-size:1.075rem}
.sg-story p{margin:0 0 1rem}
.swatches{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:1rem}
.swatch{border:var(--border-w) solid var(--border);border-radius:var(--radius-card);overflow:hidden;background:var(--surface)}
.swatch-chip{height:92px;display:flex;align-items:flex-end;padding:.6rem .75rem;font-weight:700;font-size:1.35rem;border-bottom:var(--border-w) solid var(--border)}
.swatch-info{padding:.7rem .8rem;font-size:.85rem;line-height:1.45}
.swatch-info strong{display:block;font-size:.95rem}
.swatch-info code{font-size:.85rem}
.ratio{display:inline-block;margin-top:.3rem;padding:.1rem .45rem;border-radius:999px;font-size:.75rem;font-weight:700;border:1px solid currentColor}
.ratio.pass{color:var(--text)}
.ratio.fail{color:var(--sale)}
.type-specimen{display:grid;gap:2rem}
@media (min-width:900px){.type-specimen{grid-template-columns:1fr 1fr}}
.spec-display{font-size:calc(clamp(2.75rem,8vw,4.5rem) * var(--scale));margin:0 0 .5rem}
.spec-sizes{display:grid;gap:.4rem;margin-top:1rem}
.spec-body p{margin:0 0 .75rem;max-width:36rem}
.spec-label{font-size:.85rem;color:var(--muted)}
.ui-row{display:flex;flex-wrap:wrap;gap:1rem;align-items:center;margin-bottom:1.5rem}
.price-demo{display:flex;align-items:center;gap:.75rem;font-variant-numeric:tabular-nums}
.price-demo strong{font-size:1.6rem}
.price-demo s{color:var(--muted)}
.voice-grid{display:grid;gap:1.25rem}
@media (min-width:900px){.voice-grid{grid-template-columns:1fr 1fr}}
.voice-card{padding:1.35rem;border:var(--border-w) solid var(--border);border-radius:var(--radius-card);background:var(--surface)}
.voice-card ul{margin:0;padding-left:1.1rem}
.voice-card li{margin-bottom:.4rem}
.voice-card.do{border-top:4px solid var(--primary)}
.voice-card.dont{border-top:4px solid var(--muted)}
.adjectives{display:flex;flex-wrap:wrap;gap:.5rem;margin-bottom:1.75rem}
.adjectives span{font-family:var(--font-display);font-weight:var(--display-weight);text-transform:var(--display-case);font-size:1.4rem;padding:.25rem .9rem;border-radius:var(--radius-btn);background:var(--accent);color:var(--text)}
.sample-lines{display:grid;gap:1rem;margin:0;padding:0;list-style:none}
.sample-lines li{font-family:var(--font-display);font-weight:var(--display-weight);text-transform:var(--display-case);letter-spacing:var(--display-tracking);font-size:calc(clamp(1.4rem,3.6vw,2rem) * var(--scale));line-height:1.15;padding-left:1rem;border-left:4px solid var(--primary)}
.trust-demo{display:flex;flex-wrap:wrap;gap:.6rem;list-style:none;margin:0;padding:0}
.trust-demo li{display:flex;align-items:center;gap:.5rem;padding:.55rem .9rem;border:var(--border-w) solid var(--border);border-radius:var(--radius-btn);background:var(--surface);font-weight:500;font-size:.9rem}
.trust-demo .ti{display:grid;place-items:center;width:1.6rem;height:1.6rem;border-radius:999px;background:var(--accent)}
.imagery dl{display:grid;gap:1rem;margin:0}
.imagery dt{font-weight:700}
.imagery dd{margin:.2rem 0 0;color:color-mix(in srgb,var(--text) 82%,var(--bg))}
.tags{display:flex;flex-wrap:wrap;gap:.4rem;margin-top:.35rem}
.tags span{padding:.2rem .65rem;border-radius:999px;border:var(--border-w) solid var(--border);font-size:.85rem}
.refs{display:grid;gap:1rem}
.ref{padding:1.15rem 1.25rem;border:var(--border-w) solid var(--border);border-radius:var(--radius-card)}
.ref a{font-weight:700;word-break:break-all}
.ref ul{margin:.6rem 0 0;padding-left:1.1rem;color:var(--muted)}
.why{display:grid;gap:2rem}
@media (min-width:900px){.why{grid-template-columns:1fr 1fr}}
.why h3{margin-top:0}
.why ul{margin:0;padding-left:1.1rem}
.why li{margin-bottom:.45rem}
.why-gap{font-size:1.1rem;max-width:40rem;margin:0}
.names{list-style:none;padding:0;margin:0;display:grid;gap:.6rem}
.names li{padding:.75rem .9rem;border:var(--border-w) solid var(--border);border-radius:var(--radius-card)}
.names li.chosen{border-color:var(--text);border-width:2px}
.names strong{display:block}
.names .pick{font-size:.75rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;margin-left:.4rem}
.why-full{grid-column:1/-1}
.favicon-demo{display:flex;align-items:center;gap:1rem}
.favicon-demo img{width:64px;height:64px}
`;

function ratioBadge(fg: string, bg: string, label: string): string {
  const r = contrastRatio(fg, bg);
  const pass = r >= 4.5;
  return `<span class="ratio ${pass ? "pass" : "fail"}" title="${esc(label)}">${r.toFixed(2)}:1 ${pass ? "AA" : r >= 3 ? "AA large" : "low"}</span>`;
}

function referencesHtml(brand: Brand): string {
  return `<div class="refs">${brand.references
    .map(
      (r) => `<div class="ref">${
        // Defence in depth for brands stored before references were https-only.
        /^https:\/\//i.test(r.url)
          ? `<a href="${esc(r.url)}" rel="noopener nofollow" target="_blank">${esc(r.url)}</a>`
          : `<span>${esc(r.url)}</span>`
      }${r.takeaways.length ? `<ul>${r.takeaways.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</div>`,
    )
    .join("")}</div>`;
}

/** Decision trail near the top of the style guide: what the research found, the gap, the names considered. */
function whyThisBrand(brand: Brand): string {
  const r = brand.rationale;
  if (!r && !brand.references.length) return "";
  const chosen = r?.chosen.trim().toLowerCase();
  const parts: string[] = [];
  if (r) {
    parts.push(`<div class="why-full"><h3>The gap</h3><p class="why-gap">${esc(r.gap)}</p></div>`);
    if (r.landscape.length) {
      parts.push(`<div><h3>What the research found</h3><ul>${r.landscape.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`);
    }
    const names = r.nameOptions.length ? r.nameOptions : [{ name: r.chosen, why: r.why }];
    parts.push(`<div><h3>Names considered</h3><ul class="names">${names
      .map((n) => {
        const isChosen = n.name.trim().toLowerCase() === chosen;
        return `<li${isChosen ? ' class="chosen"' : ""}><strong>${esc(n.name)}${isChosen ? '<span class="pick">Chosen</span>' : ""}</strong>${esc(n.why)}</li>`;
      })
      .join("")}</ul></div>`);
    parts.push(`<div class="why-full"><h3>Why ${esc(r.chosen)}</h3><p class="why-gap">${esc(r.why)}</p></div>`);
  }
  if (brand.references.length) parts.push(`<div class="why-full"><h3>Brands we looked at</h3>${referencesHtml(brand)}</div>`);
  return `<section class="sg-section" aria-labelledby="sg-why">
    <h2 class="display" id="sg-why">Why this brand</h2>
    <div class="why">${parts.join("")}</div>
  </section>`;
}

export function renderStyleGuide(env: Env, brand: Brand): string {
  const p = brand.palette;
  const t = brand.typography;
  const swatches: { key: keyof Brand["palette"]; name: string; on: string; vs: { fg: string; bg: string; label: string } }[] = [
    { key: "bg", name: "Background", on: p.text, vs: { fg: p.text, bg: p.bg, label: "text on bg" } },
    { key: "surface", name: "Surface", on: p.text, vs: { fg: p.text, bg: p.surface, label: "text on surface" } },
    { key: "text", name: "Text", on: p.bg, vs: { fg: p.text, bg: p.bg, label: "text on bg" } },
    { key: "muted", name: "Muted", on: p.bg, vs: { fg: p.muted, bg: p.bg, label: "muted on bg" } },
    { key: "primary", name: "Primary", on: p.onPrimary, vs: { fg: p.onPrimary, bg: p.primary, label: "onPrimary on primary" } },
    { key: "onPrimary", name: "On primary", on: p.primary, vs: { fg: p.onPrimary, bg: p.primary, label: "onPrimary on primary" } },
    { key: "accent", name: "Accent", on: p.text, vs: { fg: p.text, bg: p.accent, label: "text on accent" } },
    { key: "border", name: "Border", on: p.text, vs: { fg: p.border, bg: p.bg, label: "border on bg" } },
    { key: "sale", name: "Sale", on: p.bg, vs: { fg: p.sale, bg: p.bg, label: "sale on bg" } },
  ];

  const body = `
<div class="container sg">
  <header class="sg-hero">
    <p class="sg-kicker">Brand style guide</p>
    <h1 class="sg-logo">${logoHtml(brand)}</h1>
    <p class="sg-tagline">${esc(brand.tagline)}</p>
    <div class="sg-meta">
      <span class="sg-pill">${esc(brand.category)}</span>
      <span class="sg-pill">${esc(brand.market)}</span>
      <a class="sg-pill" href="${esc(brandPath(brand))}">View shop &rarr;</a>
    </div>
  </header>

  ${whyThisBrand(brand)}

  <section class="sg-section" aria-labelledby="sg-story">
    <h2 class="display" id="sg-story">Story</h2>
    <div class="sg-story">${paragraphs(brand.story)}</div>
  </section>

  <section class="sg-section" aria-labelledby="sg-palette">
    <h2 class="display" id="sg-palette">Palette</h2>
    <div class="swatches">${swatches
      .map(
        (s) => `
      <div class="swatch">
        <div class="swatch-chip" style="background:${esc(p[s.key])};color:${esc(s.on)}">Aa</div>
        <div class="swatch-info"><strong>${esc(s.name)}</strong><code>${esc(p[s.key].toUpperCase())}</code><br>${ratioBadge(s.vs.fg, s.vs.bg, s.vs.label)} <span class="spec-label">${esc(s.vs.label)}</span></div>
      </div>`,
      )
      .join("")}</div>
  </section>

  <section class="sg-section" aria-labelledby="sg-type">
    <h2 class="display" id="sg-type">Typography</h2>
    <div class="type-specimen">
      <div>
        <h3>Display &middot; ${esc(t.display.family)} ${t.display.weight}${t.display.case === "upper" ? " &middot; uppercase" : ""}</h3>
        <p class="display spec-display">${esc(brand.voice.sampleLines[0] ?? brand.name)}</p>
        <div class="spec-sizes">
          <span class="display" style="font-size:calc(2rem * var(--scale))">${esc(brand.name)} 2rem</span>
          <span class="display" style="font-size:calc(1.4rem * var(--scale))">${esc(brand.name)} 1.4rem</span>
        </div>
      </div>
      <div class="spec-body">
        <h3>Body &middot; ${esc(t.body.family)} ${t.body.weight} / 500 / 700 &middot; scale ${esc(t.scale)}</h3>
        ${paragraphs(brand.story.split(/\n\s*\n/)[0])}
        <p><strong>Bold 700.</strong> <span style="font-weight:500">Medium 500 for labels and chips.</span></p>
      </div>
    </div>
  </section>

  <section class="sg-section" aria-labelledby="sg-ui">
    <h2 class="display" id="sg-ui">Components</h2>
    <h3>Buttons &middot; ${esc(brand.shape.buttonStyle)}, ${esc(brand.shape.radius)} corners, ${brand.shape.borderWeight}px borders</h3>
    <div class="ui-row">
      <button type="button" class="btn btn-primary"><span class="btn-label">Add to cart</span>${spinner}</button>
      <button type="button" class="btn btn-secondary"><span class="btn-label">Buy now</span>${spinner}</button>
      <button type="button" class="btn btn-primary" disabled><span class="btn-label">Sold out</span>${spinner}</button>
    </div>
    <h3>Variant chips, price and badge</h3>
    <div class="ui-row">
      <button type="button" class="chip" aria-pressed="true">Selected</button>
      <button type="button" class="chip" aria-pressed="false">Option</button>
      <button type="button" class="chip" aria-pressed="false" disabled>Unavailable</button>
      <span class="price-demo"><strong>₹949</strong><s>₹1,099</s><span class="badge">14% OFF</span></span>
    </div>
    ${
      brand.trustPoints.length
        ? `<h3>Trust points</h3><ul class="trust-demo">${brand.trustPoints
            .map((tp) => `<li><span class="ti">${brandIcon(tp.icon, 14)}</span>${esc(tp.label)}</li>`)
            .join("")}</ul>`
        : ""
    }
    <h3 style="margin-top:1.75rem">Favicon</h3>
    <div class="favicon-demo"><img src="${esc(brandPath(brand))}/favicon.svg" alt="" width="64" height="64"><span class="spec-label">Monogram &ldquo;${esc(monogramFor(brand))}&rdquo; on primary</span></div>
  </section>

  <section class="sg-section" aria-labelledby="sg-voice">
    <h2 class="display" id="sg-voice">Voice</h2>
    <div class="adjectives">${brand.voice.adjectives.map((a) => `<span>${esc(a)}</span>`).join("")}</div>
    <div class="voice-grid">
      <div class="voice-card do"><h3>Do</h3><ul>${brand.voice.do.map((d) => `<li>${esc(d)}</li>`).join("")}</ul></div>
      <div class="voice-card dont"><h3>Don&rsquo;t</h3><ul>${brand.voice.dont.map((d) => `<li>${esc(d)}</li>`).join("")}</ul></div>
    </div>
    <h3 style="margin-top:2rem">Sample lines</h3>
    <ul class="sample-lines">${brand.voice.sampleLines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
  </section>

  <section class="sg-section imagery" aria-labelledby="sg-imagery">
    <h2 class="display" id="sg-imagery">Imagery</h2>
    <dl>
      <div><dt>Style</dt><dd>${esc(brand.imagery.style)}</dd></div>
      <div><dt>Background</dt><dd>${esc(brand.imagery.background)}</dd></div>
      ${brand.imagery.props.length ? `<div><dt>Props</dt><dd class="tags">${brand.imagery.props.map((x) => `<span>${esc(x)}</span>`).join("")}</dd></div>` : ""}
      ${brand.imagery.avoid.length ? `<div><dt>Avoid</dt><dd class="tags">${brand.imagery.avoid.map((x) => `<span>${esc(x)}</span>`).join("")}</dd></div>` : ""}
    </dl>
  </section>

</div>`;

  return renderLayout({
    env,
    brand,
    title: `Style guide | ${brand.name}`,
    description: brand.tagline,
    css: CSS,
    body,
  });
}
